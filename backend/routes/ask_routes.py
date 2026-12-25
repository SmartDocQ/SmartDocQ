from flask import Blueprint, request, jsonify
import logging

from config import URL_REGEX, FLASK_DEBUG
from indexing.indexer import start_background_indexing
from state.memory_store import consent_state, general_fallback
from services.retrieval_service import retrieve_context, fetch_doc_meta_cached
from services.vector_versioning import get_reindex_status
from services.llm_service import generate_answer_from_context, generate_general_answer
from utils.security import classify_smalltalk, contains_profanity, contains_jailbreak_attempt
from utils.formatting import format_response, is_out_of_doc_answer

ask_bp = Blueprint("ask", __name__)

logger = logging.getLogger(__name__)

_NO_CONTEXT_MSG = "I couldn't find this in your document. Answer from general knowledge?"
_FALLBACK_PROMPT = _NO_CONTEXT_MSG

_SMALLTALK_REPLIES = {
    "greeting": "Hello! Ask me anything about your uploaded document.",
    "thanks": "You're welcome! Let me know if you have any questions about your document.",
    "goodbye": "Goodbye! Feel free to come back anytime.",
    "ack": "Got it! Ask me a question about your document whenever you're ready.",
}


@ask_bp.route("/api/document/ask", methods=["POST"])
def ask_doc():
    import time
    t_start = time.perf_counter()
    retrieval_ms = 0.0
    llm_ms = 0.0

    data = request.get_json(silent=True) or {}
    question = data.get("question", "").strip()
    doc_id = data.get("doc_id", "").strip()

    if not question:
        return jsonify({"error": "Missing question"}), 400

    # --- Greeting / small-talk (short fixed reply, no retrieval or LLM call) ---
    smalltalk_kind = classify_smalltalk(question)
    if smalltalk_kind:
        if doc_id and (general_fallback.get(doc_id) or {}).get("awaiting"):
            general_fallback[doc_id] = {"awaiting": False}
        return jsonify({
            "answer": _SMALLTALK_REPLIES[smalltalk_kind],
            "requireConfirmation": False,
        })

    # --- Input guards ---
    if URL_REGEX.search(question):
        return jsonify({"answer": "⚠️ No links allowed. Please ask using text only."}), 422
    if contains_profanity(question):
        return jsonify({"answer": "⚠️ Please avoid using offensive words."}), 422
    if contains_jailbreak_attempt(question):
        return jsonify({
            "answer": (
                "⚠️ Your message contains instructions intended to override the assistant’s safety rules. "
                "Please ask a question about the uploaded document content."
            ),
            "requireConfirmation": False,
        }), 422

    if not doc_id:
        return jsonify({"error": "Missing doc_id"}), 400

    try:
        # --- Consent gate ---
        state = consent_state.get(doc_id) or {"sensitive": False, "confirmed": False, "awaiting": False}
        if state.get("sensitive") and not state.get("confirmed"):
            q_lower = question.lower().strip()
            if q_lower in ("y", "yes"):
                state.update({"confirmed": True, "awaiting": False})
                consent_state[doc_id] = state
                return jsonify({"answer": "Proceeding. You can now ask questions about this document.", "requireConfirmation": False})
            if q_lower in ("n", "no"):
                state["awaiting"] = False
                consent_state[doc_id] = state
                return jsonify({"answer": "Chat cancelled. Please re-upload a cleaned version of the document without sensitive data.", "requireConfirmation": False})
            state["awaiting"] = True
            consent_state[doc_id] = state
            return jsonify({
                "answer": "⚠️ Sensitive or private information detected in this document (e.g., personal IDs, contact info, or financial data).\nDo you still want to proceed with chatting about it? (y/n)",
                "requireConfirmation": True,
                "sensitiveSummary": state.get("summary", {}),
            })

        # --- General-knowledge fallback gate ---
        gf = general_fallback.get(doc_id) or {"awaiting": False}
        if gf.get("awaiting"):
            q_lower = question.lower().strip().rstrip(".!?,")
            if q_lower in ("y", "yes"):
                orig_q = gf.get("pending_question") or ""
                general_fallback[doc_id] = {"awaiting": False}
                if not orig_q:
                    return jsonify({"answer": "Okay, please ask your question again."})
                answer = generate_general_answer(orig_q)
                if not answer:
                    return jsonify({"answer": "⚠️ Could not generate a general answer."})
                return jsonify({
                    "answer": f"Not from your document\n\n{format_response(answer)}",
                    "generalKnowledge": True,
                })
            if q_lower in ("n", "no"):
                general_fallback[doc_id] = {"awaiting": False}
                return jsonify({"answer": "Okay, I won't answer that. Please ask a question based on the uploaded document."})
            # Any new question cancels the pending general-knowledge offer.
            general_fallback[doc_id] = {"awaiting": False}

        # --- Background index trigger ---
        # Prefer serving only vectors generated with the active embedding model.
        # - If no vectors exist => index.
        # - If vectors exist but are from a different model => reindex (block retrieval).
        # - If vectors are legacy (no embedding_model metadata yet) => reindex in background,
        #   but still allow retrieval to preserve backward compatibility.
        current_file_hash = None
        try:
            meta = fetch_doc_meta_cached(doc_id) or {}
            current_file_hash = meta.get("contentHash")
        except Exception:
            current_file_hash = None

        status = get_reindex_status(doc_id, current_file_hash=current_file_hash)
        if status.reason in ("no_vectors", "model_mismatch", "content_hash_mismatch", "error"):
            start_background_indexing(doc_id)
            msg = "Indexing this document in the background. Please try your question again in ~30–60 seconds."
            if status.reason == "model_mismatch":
                msg = "Reindexing this document due to an embedding model change. Please try again in ~30–60 seconds."
            if status.reason == "content_hash_mismatch":
                msg = "Reindexing this document because its content changed. Please try again in ~30–60 seconds."
            return jsonify({"answer": msg, "requireConfirmation": False})
        if status.reason in ("missing_metadata", "pipeline_version_mismatch", "missing_file_hash_metadata"):
            # Existing vectors are still usable; refresh in background.
            start_background_indexing(doc_id)

        # --- Retrieve context (embedding + ranking lives in retrieval_service) ---
        t_ret_start = time.perf_counter()
        context, err = retrieve_context(question, doc_id)
        retrieval_ms = (time.perf_counter() - t_ret_start) * 1000

        if err:
            return jsonify({"error": err}), 500
        if context is None:
            general_fallback[doc_id] = {"awaiting": True, "pending_question": question}
            return jsonify({"answer": _NO_CONTEXT_MSG, "offerGeneralFallback": True})

        # --- Generate answer ---
        t_llm_start = time.perf_counter()
        raw_text = generate_answer_from_context(question, context)
        llm_ms = (time.perf_counter() - t_llm_start) * 1000

        if not raw_text:
            return jsonify({"answer": "⚠️ Could not generate answer."})

        if is_out_of_doc_answer(raw_text):
            general_fallback[doc_id] = {"awaiting": True, "pending_question": question}
            total_ms = (time.perf_counter() - t_start) * 1000
            logger.info(
                "[Ask Latency] doc_id=%s retrieval_ms=%.2f llm_ms=%.2f total_ms=%.2f",
                doc_id, retrieval_ms, llm_ms, total_ms
            )
            return jsonify({"answer": _NO_CONTEXT_MSG, "offerGeneralFallback": True, "requireConfirmation": False})

        total_ms = (time.perf_counter() - t_start) * 1000
        logger.info(
            "[Ask Latency] doc_id=%s retrieval_ms=%.2f llm_ms=%.2f total_ms=%.2f",
            doc_id, retrieval_ms, llm_ms, total_ms
        )
        return jsonify({"answer": format_response(raw_text), "requireConfirmation": False})

    except Exception as e:
        logger.exception("Unexpected error in /api/document/ask")
        message = str(e) if FLASK_DEBUG else "An unexpected server error occurred."
        return jsonify({"error": message}), 500
