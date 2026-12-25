"""Task-aware LLM router with multi-provider fallback execution (Gemini & Groq).

Responsible for:
- Multi-provider task policy routing (Gemini vs Groq)
- Per-task and shared request latency budget enforcement
- Exception-type and HTTP status-code error classification
- Provider cooldowns on rate limits, missing models, and auth errors
- Safe observability logging (provider, model, duration, token usage)
"""

import asyncio
import logging
import time
from typing import Any, Dict, Optional, Tuple

import groq
from google.api_core import exceptions as google_exceptions

import config
from services.gemini_client import genai

logger = logging.getLogger(__name__)

# Policy mapping:
# task -> (primary_provider, fallback_provider)
ROUTING_POLICY: Dict[str, Tuple[str, ...]] = {
    "qa": ("gemini", "groq"),
    "general_qa": ("groq", "gemini"),
    "summarization": ("gemini", "groq"),
    "quiz": ("groq", "gemini"),
    "flashcards": ("groq", "gemini"),
    "conversation": ("groq", "gemini"),
}

BATCH_TASKS = {"quiz", "flashcards", "summarization"}

# Fallback-eligible categories
RETRYABLE_CATEGORIES = {
    "empty_response",
    "truncated_response",
    "model_not_found",
    "auth_error",
    "rate_limit",
    "timeout",
    "network_error",
    "server_error",
}

LONG_COOLDOWN_CATEGORIES = {"auth_error", "model_not_found"}


class EmptyResponseError(RuntimeError):
    """Raised when a provider returns an empty completion."""


class TruncatedResponseError(RuntimeError):
    """Raised when a JSON-mode completion is cut off by token limits."""


def _extract_status_code(err: Exception) -> Optional[int]:
    for attr in ("status_code", "code"):
        val = getattr(err, attr, None)
        if isinstance(val, int):
            return val
    resp = getattr(err, "response", None)
    if resp is not None:
        status = getattr(resp, "status_code", None)
        if isinstance(status, int):
            return status
    return None


def _classify_error(err: Exception) -> str:
    """Classify SDK exceptions by exception type and HTTP status code (never message text)."""
    if err is None:
        return "unknown"

    if isinstance(err, EmptyResponseError):
        return "empty_response"
    if isinstance(err, TruncatedResponseError):
        return "truncated_response"

    # Typed timeout exceptions
    if isinstance(
        err,
        (
            TimeoutError,
            asyncio.TimeoutError,
            groq.APITimeoutError,
            google_exceptions.DeadlineExceeded,
        ),
    ):
        return "timeout"

    # Typed rate-limit exceptions
    if isinstance(
        err,
        (
            groq.RateLimitError,
            google_exceptions.ResourceExhausted,
            google_exceptions.TooManyRequests,
        ),
    ):
        return "rate_limit"

    # Typed auth exceptions
    if isinstance(
        err,
        (
            groq.AuthenticationError,
            groq.PermissionDeniedError,
            google_exceptions.Unauthenticated,
            google_exceptions.PermissionDenied,
        ),
    ):
        return "auth_error"

    # Typed missing-model / not-found exceptions
    if isinstance(
        err,
        (
            groq.NotFoundError,
            google_exceptions.NotFound,
        ),
    ):
        return "model_not_found"

    # Typed bad-request exceptions
    if isinstance(
        err,
        (
            groq.BadRequestError,
            groq.UnprocessableEntityError,
            google_exceptions.InvalidArgument,
        ),
    ):
        return "invalid_request"

    # Typed server errors
    if isinstance(
        err,
        (
            groq.InternalServerError,
            google_exceptions.InternalServerError,
            google_exceptions.ServiceUnavailable,
        ),
    ):
        return "server_error"

    # Typed connection / network errors
    if isinstance(
        err,
        (
            groq.APIConnectionError,
            ConnectionError,
        ),
    ):
        return "network_error"

    # Fallback to HTTP status_code attribute on generic API errors
    status = _extract_status_code(err)
    if status is not None:
        if status in (401, 402, 403):
            return "auth_error"
        if status == 404:
            return "model_not_found"
        if status == 429:
            return "rate_limit"
        if status in (408, 504):
            return "timeout"
        if status in (400, 422):
            return "invalid_request"
        if status >= 500:
            return "server_error"

    return "unknown"


def _is_gpt_oss_model(model: str) -> bool:
    return "gpt-oss" in (model or "").lower()


def _gpt_oss_max_tokens(max_tokens: Optional[int]) -> int:
    if max_tokens is None:
        return 2048
    return max(int(max_tokens), 2048)


def _extract_openai_usage(completion: Any) -> Dict[str, Optional[int]]:
    usage = getattr(completion, "usage", None)
    if not usage:
        return {}
    return {
        "prompt_tokens": getattr(usage, "prompt_tokens", None),
        "completion_tokens": getattr(usage, "completion_tokens", None),
        "total_tokens": getattr(usage, "total_tokens", None),
    }


def _extract_gemini_usage(resp: Any) -> Dict[str, Optional[int]]:
    meta = getattr(resp, "usage_metadata", None)
    if not meta:
        return {}
    return {
        "prompt_tokens": getattr(meta, "prompt_token_count", None),
        "completion_tokens": getattr(meta, "candidates_token_count", None),
        "total_tokens": getattr(meta, "total_token_count", None),
    }


class LLMRouter:
    def __init__(self):
        self._groq_client = None
        self._cooldowns: Dict[str, float] = {}
        self._last_usage: Dict[str, Optional[int]] = {}

    def _has_api_key(self, provider: str) -> bool:
        if provider == "gemini":
            return bool((getattr(config, "GEMINI_API_KEY", "") or "").strip())
        if provider == "groq":
            return bool((getattr(config, "GROQ_API_KEY", "") or "").strip())
        return False

    def _is_cooling(self, provider: str) -> bool:
        until = self._cooldowns.get(provider)
        if until is None:
            return False
        if time.monotonic() < until:
            return True
        self._cooldowns.pop(provider, None)
        return False

    def _set_cooldown(self, provider: str, category: str) -> None:
        if category == "rate_limit":
            sec = float(getattr(config, "LLM_RATE_LIMIT_COOLDOWN_SEC", 30))
        elif category in LONG_COOLDOWN_CATEGORIES:
            sec = float(getattr(config, "LLM_PERM_ERROR_COOLDOWN_SEC", 300))
        else:
            return
        if sec > 0:
            self._cooldowns[provider] = time.monotonic() + sec

    def _get_groq_client(self) -> groq.Groq:
        if self._groq_client is None:
            self._groq_client = groq.Groq(api_key=config.GROQ_API_KEY, max_retries=0)
        return self._groq_client

    def _generate_gemini(
        self,
        prompt: str,
        response_json: bool,
        temperature: float,
        max_tokens: Optional[int],
        timeout: float,
    ) -> str:
        gen_config: Dict[str, Any] = {"temperature": temperature}
        if response_json:
            gen_config["response_mime_type"] = "application/json"
        if max_tokens:
            gen_config["max_output_tokens"] = max_tokens

        model = genai.GenerativeModel(config.TEXT_MODEL, generation_config=gen_config if gen_config else None)
        resp = model.generate_content(prompt, request_options={"timeout": float(timeout)})
        self._last_usage = _extract_gemini_usage(resp)

        if response_json and resp and getattr(resp, "candidates", None):
            finish_reason = getattr(resp.candidates[0], "finish_reason", None)
            finish_name = getattr(finish_reason, "name", str(finish_reason)).upper()
            if finish_name in ("MAX_TOKENS", "2"):
                raise TruncatedResponseError("Gemini JSON response truncated at max_output_tokens")

        text = getattr(resp, "text", None) if resp else None
        if text and text.strip():
            return text.strip()
        raise EmptyResponseError("Empty response from Gemini")

    def _generate_groq(
        self,
        prompt: str,
        response_json: bool,
        temperature: float,
        max_tokens: Optional[int],
        timeout: float,
    ) -> str:
        client = self._get_groq_client()
        model_name = config.GROQ_MODEL
        kwargs: Dict[str, Any] = {
            "model": model_name,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": temperature,
            "timeout": float(timeout),
        }
        if response_json:
            kwargs["response_format"] = {"type": "json_object"}
        if _is_gpt_oss_model(model_name):
            kwargs["reasoning_effort"] = "low"
            kwargs["max_tokens"] = _gpt_oss_max_tokens(max_tokens)
        elif max_tokens:
            kwargs["max_tokens"] = max_tokens

        chat_completion = client.chat.completions.create(**kwargs)
        self._last_usage = _extract_openai_usage(chat_completion)

        choice = (
            chat_completion.choices[0]
            if chat_completion and getattr(chat_completion, "choices", None)
            else None
        )
        if response_json and choice and getattr(choice, "finish_reason", None) == "length":
            raise TruncatedResponseError("Groq JSON response truncated at max_tokens")

        content = getattr(getattr(choice, "message", None), "content", None) if choice else None
        if content and content.strip():
            return content.strip()
        raise EmptyResponseError("Empty response from Groq")

    def _call_provider(
        self,
        provider: str,
        prompt: str,
        response_json: bool,
        temperature: float,
        max_tokens: Optional[int],
        timeout: float,
    ) -> dict:
        self._last_usage = {}
        if provider == "gemini":
            text = self._generate_gemini(prompt, response_json, temperature, max_tokens, timeout)
            return {"text": text, "model": config.TEXT_MODEL}
        if provider == "groq":
            text = self._generate_groq(prompt, response_json, temperature, max_tokens, timeout)
            return {"text": text, "model": config.GROQ_MODEL}
        raise ValueError(f"Unknown provider: {provider}")

    def _budget_for_task(self, task: str) -> float:
        if task in BATCH_TASKS:
            return float(getattr(config, "LLM_BATCH_TOTAL_TIMEOUT", 25))
        return float(getattr(config, "LLM_TOTAL_TIMEOUT", 15))

    def generate(
        self,
        task: str,
        prompt: str,
        response_json: bool = False,
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        deadline: Optional[float] = None,
    ) -> dict:
        """Route generation request through available providers within total latency budget."""
        if task not in ROUTING_POLICY:
            raise ValueError(f"Unknown task: '{task}'. Supported tasks: {list(ROUTING_POLICY.keys())}")

        providers = ROUTING_POLICY[task]
        start_time = time.perf_counter()
        if deadline is None:
            deadline = start_time + self._budget_for_task(task)

        eligible = [p for p in providers if self._has_api_key(p) and not self._is_cooling(p)]
        if not eligible:
            raise RuntimeError("No LLM providers are currently available (missing API keys or in cooldown).")

        last_provider_err = None
        provider_fallback_reason = None

        for attempt_idx, provider in enumerate(eligible):
            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                logger.error("[LLMRouter] Latency budget exhausted for task='%s'.", task)
                if last_provider_err:
                    raise last_provider_err
                raise TimeoutError(f"[LLMRouter] Latency budget exhausted before calling provider '{provider}'.")

            attempt_timeout = min(
                float(config.LLM_PRIMARY_TIMEOUT if attempt_idx == 0 else config.LLM_FALLBACK_TIMEOUT),
                max(0.0, remaining),
            )
            if attempt_timeout <= 0:
                if last_provider_err:
                    raise last_provider_err
                raise TimeoutError(f"[LLMRouter] Latency budget exhausted before calling provider '{provider}'.")

            call_start = time.perf_counter()
            try:
                result = self._call_provider(
                    provider=provider,
                    prompt=prompt,
                    response_json=response_json,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=attempt_timeout,
                )
                duration_ms = round((time.perf_counter() - call_start) * 1000, 1)
                usage = self._last_usage or {}
                logger.info(
                    "[LLMRouter] task=%s provider=%s model=%s duration_ms=%.1f prompt_tokens=%s completion_tokens=%s total_tokens=%s",
                    task,
                    provider,
                    result["model"],
                    duration_ms,
                    usage.get("prompt_tokens"),
                    usage.get("completion_tokens"),
                    usage.get("total_tokens"),
                )

                fallback_used = attempt_idx > 0
                fallback_reason = provider_fallback_reason if fallback_used else None

                return {
                    "text": result["text"],
                    "provider": provider,
                    "model": result["model"],
                    "fallback_used": fallback_used,
                    "fallback_reason": fallback_reason,
                }
            except Exception as err:
                category = _classify_error(err)
                last_provider_err = err
                self._set_cooldown(provider, category)

                log_fn = logger.error if category in LONG_COOLDOWN_CATEGORIES else logger.warning
                log_fn(
                    "[LLMRouter] Provider '%s' failed for task='%s'. Category='%s', ErrorType=%s",
                    provider,
                    task,
                    category,
                    type(err).__name__,
                )

                if category not in RETRYABLE_CATEGORIES:
                    raise err

                provider_fallback_reason = category
                if attempt_idx == len(eligible) - 1:
                    raise err

        if last_provider_err:
            raise last_provider_err
        raise RuntimeError("LLM routing failed for all providers.")


router = LLMRouter()
generate = router.generate
