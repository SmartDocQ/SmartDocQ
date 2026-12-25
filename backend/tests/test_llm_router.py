import logging
import time
from unittest.mock import ANY, MagicMock, patch

import pytest
from google.api_core import exceptions as google_exceptions

import config
from config import GROQ_MODEL, TEXT_MODEL
from services.llm_router import (
    EmptyResponseError,
    LLMRouter,
    ROUTING_POLICY,
    TruncatedResponseError,
    _classify_error,
)


class _StatusError(Exception):
    def __init__(self, status_code: int, message: str = "err"):
        super().__init__(message)
        self.status_code = status_code


@pytest.fixture(autouse=True)
def _mock_api_keys(monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(config, "GROQ_API_KEY", "test-groq-key")


def test_task_validation():
    router = LLMRouter()
    with pytest.raises(ValueError, match="Unknown task: 'invalid_task'"):
        router.generate(task="invalid_task", prompt="Test")


def test_routing_policy_is_configured():
    assert ROUTING_POLICY["qa"] == ("gemini", "groq")
    assert ROUTING_POLICY["general_qa"] == ("groq", "gemini")
    assert ROUTING_POLICY["summarization"] == ("gemini", "groq")
    assert ROUTING_POLICY["quiz"] == ("groq", "gemini")
    assert ROUTING_POLICY["flashcards"] == ("groq", "gemini")
    assert ROUTING_POLICY["conversation"] == ("groq", "gemini")


def test_classify_error_by_type_and_status_code_not_text():
    assert _classify_error(Exception("429 Too Many Requests timeout 401")) == "unknown"
    assert _classify_error(_StatusError(429, "anything")) == "rate_limit"
    assert _classify_error(_StatusError(401, "anything")) == "auth_error"
    assert _classify_error(_StatusError(402, "anything")) == "auth_error"
    assert _classify_error(_StatusError(403, "anything")) == "auth_error"
    assert _classify_error(_StatusError(404, "anything")) == "model_not_found"
    assert _classify_error(_StatusError(408, "anything")) == "timeout"
    assert _classify_error(_StatusError(503, "anything")) == "server_error"
    assert _classify_error(_StatusError(400, "anything")) == "invalid_request"
    assert _classify_error(TimeoutError("x")) == "timeout"
    assert _classify_error(ConnectionError("x")) == "network_error"
    assert _classify_error(google_exceptions.ResourceExhausted("x")) == "rate_limit"
    assert _classify_error(EmptyResponseError("x")) == "empty_response"
    assert _classify_error(TruncatedResponseError("x")) == "truncated_response"


@patch.object(LLMRouter, "_generate_gemini")
@patch.object(LLMRouter, "_generate_groq")
def test_primary_provider_selection(mock_groq, mock_gemini):
    mock_gemini.return_value = "Gemini answer"
    mock_groq.return_value = "Groq answer"

    router = LLMRouter()

    res = router.generate(task="qa", prompt="What is SmartDoc?")
    assert res["provider"] == "gemini"
    assert res["model"] == TEXT_MODEL
    assert res["text"] == "Gemini answer"
    assert res["fallback_used"] is False
    assert res["fallback_reason"] is None
    mock_gemini.assert_called_once()

    res2 = router.generate(task="general_qa", prompt="Hello world")
    assert res2["provider"] == "groq"
    assert res2["model"] == GROQ_MODEL
    assert res2["text"] == "Groq answer"
    assert res2["fallback_used"] is False
    mock_groq.assert_called_once()


@patch.object(LLMRouter, "_generate_gemini")
@patch.object(LLMRouter, "_generate_groq")
def test_fallback_on_empty_missing_model_auth_rate_limit_timeout_and_server_error(mock_groq, mock_gemini):
    for err, expected_reason in [
        (EmptyResponseError("empty"), "empty_response"),
        (_StatusError(404, "missing model"), "model_not_found"),
        (_StatusError(401, "bad key"), "auth_error"),
        (_StatusError(429, "rate limit"), "rate_limit"),
        (TimeoutError("timed out"), "timeout"),
        (_StatusError(503, "server down"), "server_error"),
    ]:
        router = LLMRouter()
        mock_gemini.reset_mock()
        mock_groq.reset_mock()
        mock_gemini.side_effect = err
        mock_groq.return_value = "Fallback Groq Answer"

        res = router.generate(task="qa", prompt="Explain RAG")
        assert res["provider"] == "groq"
        assert res["text"] == "Fallback Groq Answer"
        assert res["fallback_used"] is True
        assert res["fallback_reason"] == expected_reason


def test_skip_missing_api_keys_and_all_unavailable(monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "GROQ_API_KEY", "test-groq-key")

    router = LLMRouter()
    with patch.object(router, "_generate_gemini") as mock_gem, patch.object(
        router, "_generate_groq", return_value="Groq ok"
    ) as mock_groq:
        res = router.generate(task="qa", prompt="Hi")
        mock_gem.assert_not_called()
        mock_groq.assert_called_once()
        assert res["fallback_used"] is False
        assert res["provider"] == "groq"

    monkeypatch.setattr(config, "GROQ_API_KEY", "")
    with pytest.raises(RuntimeError, match="No LLM providers"):
        router.generate(task="qa", prompt="Hi")


def test_rate_limit_and_auth_cooldowns_and_error_log(caplog):
    router = LLMRouter()
    with caplog.at_level(logging.ERROR), patch.object(
        router, "_generate_gemini", side_effect=_StatusError(429)
    ) as mock_gem, patch.object(router, "_generate_groq", return_value="Groq ok"):
        res1 = router.generate(task="qa", prompt="Q1")
        assert res1["provider"] == "groq"
        res2 = router.generate(task="qa", prompt="Q2")
        assert res2["provider"] == "groq"
        assert mock_gem.call_count == 1

    router2 = LLMRouter()
    caplog.clear()
    with caplog.at_level(logging.ERROR), patch.object(
        router2, "_generate_gemini", side_effect=_StatusError(401)
    ) as mock_gem2, patch.object(router2, "_generate_groq", return_value="Groq ok"):
        res = router2.generate(task="qa", prompt="Q1")
        assert res["provider"] == "groq"
        assert any("auth_error" in rec.message for rec in caplog.records)
        router2.generate(task="qa", prompt="Q2")
        assert mock_gem2.call_count == 1


@patch("services.llm_router.groq.Groq")
def test_groq_client_sets_max_retries_zero(mock_groq_cls):
    router = LLMRouter()
    router._get_groq_client()
    mock_groq_cls.assert_called_once_with(api_key="test-groq-key", max_retries=0)


@patch.object(LLMRouter, "_get_groq_client")
def test_gpt_oss_reasoning_effort_low_and_cutoff_json_failure(mock_get_client):
    mock_client = MagicMock()
    mock_choice = MagicMock()
    mock_choice.finish_reason = "length"
    mock_choice.message.content = '{"questions": [{"q":'
    mock_completion = MagicMock()
    mock_completion.choices = [mock_choice]
    mock_client.chat.completions.create.return_value = mock_completion
    mock_get_client.return_value = mock_client

    router = LLMRouter()
    with pytest.raises(TruncatedResponseError):
        router._generate_groq("Prompt", response_json=True, temperature=0.4, max_tokens=500, timeout=10)

    kwargs = mock_client.chat.completions.create.call_args[1]
    assert kwargs["reasoning_effort"] == "low"
    assert kwargs["max_tokens"] == 2048


def test_per_task_budgets_and_shared_deadline():
    router = LLMRouter()
    assert router._budget_for_task("qa") < router._budget_for_task("quiz")
    assert router._budget_for_task("quiz") == router._budget_for_task("flashcards")
    assert router._budget_for_task("quiz") == router._budget_for_task("summarization")

    expired_deadline = time.perf_counter() - 0.1
    with pytest.raises(TimeoutError):
        router.generate(task="quiz", prompt="Test", deadline=expired_deadline)


def test_safe_observability_logging_never_logs_prompts_or_keys(caplog):
    router = LLMRouter()
    secret_prompt = "TOP_SECRET_PROMPT_CONTENT_XYZ"
    with caplog.at_level(logging.INFO), patch.object(
        router, "_generate_gemini", return_value="OK"
    ):
        router._last_usage = {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}
        router.generate(task="qa", prompt=secret_prompt)

    joined = "\n".join(rec.message for rec in caplog.records)
    assert "provider=gemini" in joined
    assert f"model={TEXT_MODEL}" in joined
    assert "duration_ms=" in joined
    assert "total_tokens=" in joined
    assert secret_prompt not in joined
    assert "test-gemini-key" not in joined


@patch("services.llm_router.genai")
def test_generate_gemini_json(mock_genai):
    mock_model = MagicMock()
    mock_resp = MagicMock()
    mock_resp.text = '{"answer": "JSON result"}'
    mock_resp.candidates = []
    mock_model.generate_content.return_value = mock_resp
    mock_genai.GenerativeModel.return_value = mock_model

    router = LLMRouter()
    res = router._generate_gemini("Prompt text", response_json=True, temperature=0.5, max_tokens=100, timeout=10)

    assert res == '{"answer": "JSON result"}'
    mock_genai.GenerativeModel.assert_called_once_with(
        ANY,
        generation_config={"temperature": 0.5, "response_mime_type": "application/json", "max_output_tokens": 100},
    )


@patch.object(LLMRouter, "_generate_gemini")
@patch.object(LLMRouter, "_generate_groq")
def test_fallback_float_timeout_preservation(mock_groq, mock_gemini):
    mock_gemini.side_effect = _StatusError(429)
    mock_groq.return_value = "Groq Float Timeout Answer"

    router = LLMRouter()
    with patch("time.perf_counter", side_effect=[100.0, 100.0, 100.0, 114.2, 114.2, 114.3]):
        res = router.generate(task="qa", prompt="Test float budget")

    assert res["provider"] == "groq"
    assert res["text"] == "Groq Float Timeout Answer"
    timeout_arg = mock_groq.call_args[0][4]
    assert timeout_arg == pytest.approx(0.8, abs=1e-2)
