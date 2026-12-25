import sys
from pathlib import Path
from unittest.mock import patch

from flask import Flask

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routes.ask_routes import ask_bp
from state.memory_store import consent_state, general_fallback
from utils.security import classify_smalltalk, is_greeting_or_smalltalk


def _make_client():
    app = Flask(__name__)
    app.register_blueprint(ask_bp)
    return app.test_client()


def test_smalltalk_classification_whole_message_only():
    for msg in ["hi", "HI!!", "tq", "TQ 🙏", "ty!", "thx 😊", "thanks.", "ok", "Cool!!", "bye 👋"]:
        assert is_greeting_or_smalltalk(msg) is True, f"Expected smalltalk for: {msg!r}"

    assert classify_smalltalk("hi") == "greeting"
    assert classify_smalltalk("tq 🙏") == "thanks"
    assert classify_smalltalk("bye!!") == "goodbye"
    assert classify_smalltalk("cool") == "ack"

    assert is_greeting_or_smalltalk("Thanks, now explain the methodology") is False
    assert is_greeting_or_smalltalk("ok what is the accuracy?") is False


def test_smalltalk_returns_short_fixed_reply_without_retrieval_or_llm():
    client = _make_client()
    for msg in ["hi", "tq", "ty", "thx", "thanks!", "ok 😊", "cool", "bye 👋"]:
        with patch("routes.ask_routes.retrieve_context") as mock_ret, \
             patch("routes.ask_routes.generate_answer_from_context") as mock_llm, \
             patch("routes.ask_routes.generate_general_answer") as mock_gen:
            resp = client.post("/api/document/ask", json={"question": msg, "doc_id": "doc-st-1"})
            assert resp.status_code == 200
            data = resp.get_json()
            assert data["answer"]
            assert len(data["answer"]) < 120
            mock_ret.assert_not_called()
            mock_llm.assert_not_called()
            mock_gen.assert_not_called()


def test_thanks_plus_question_triggers_retrieval_and_llm():
    client = _make_client()
    consent_state.pop("doc-st-2", None)
    general_fallback.pop("doc-st-2", None)

    with patch("routes.ask_routes.fetch_doc_meta_cached", return_value={"contentHash": "h1"}), \
         patch("routes.ask_routes.get_reindex_status") as mock_status, \
         patch("routes.ask_routes.retrieve_context", return_value=("Methodology section text", None)) as mock_ret, \
         patch("routes.ask_routes.generate_answer_from_context", return_value="The methodology uses X.") as mock_llm:
        mock_status.return_value.reason = "ok"
        resp = client.post(
            "/api/document/ask",
            json={"question": "Thanks, now explain the methodology", "doc_id": "doc-st-2"},
        )
        assert resp.status_code == 200
        assert "The methodology uses X." in resp.get_json()["answer"]
        mock_ret.assert_called_once()
        mock_llm.assert_called_once()


def test_general_knowledge_fallback_yes_no_and_cancel_on_new_question():
    client = _make_client()
    doc_id = "doc-gf-1"
    consent_state.pop(doc_id, None)
    general_fallback.pop(doc_id, None)

    with patch("routes.ask_routes.fetch_doc_meta_cached", return_value={"contentHash": "h1"}), \
         patch("routes.ask_routes.get_reindex_status") as mock_status:
        mock_status.return_value.reason = "ok"

        # 1. No context -> short fallback message + offerGeneralFallback
        with patch("routes.ask_routes.retrieve_context", return_value=(None, None)):
            resp = client.post("/api/document/ask", json={"question": "What is quantum gravity?", "doc_id": doc_id})
            assert resp.status_code == 200
            data = resp.get_json()
            assert data["answer"] == "I couldn't find this in your document. Answer from general knowledge?"
            assert data["offerGeneralFallback"] is True

        # 2. Confirm with "yes" -> labeled "Not from your document"
        with patch("routes.ask_routes.generate_general_answer", return_value="Quantum gravity unifies QM and GR.") as mock_gen:
            resp = client.post("/api/document/ask", json={"question": "yes", "doc_id": doc_id})
            assert resp.status_code == 200
            data = resp.get_json()
            assert data["answer"].startswith("Not from your document\n\n")
            assert "Quantum gravity unifies QM and GR." in data["answer"]
            assert data["generalKnowledge"] is True
            mock_gen.assert_called_once_with("What is quantum gravity?")

        # 3. Trigger fallback again and decline with "n"
        with patch("routes.ask_routes.retrieve_context", return_value=(None, None)):
            client.post("/api/document/ask", json={"question": "Who won the 1998 World Cup?", "doc_id": doc_id})

        with patch("routes.ask_routes.generate_general_answer") as mock_gen:
            resp = client.post("/api/document/ask", json={"question": "n", "doc_id": doc_id})
            assert resp.status_code == 200
            mock_gen.assert_not_called()
            assert general_fallback.get(doc_id, {}).get("awaiting") is False

        # 4. Trigger fallback again, then send a new question -> cancels offer and answers from doc
        with patch("routes.ask_routes.retrieve_context", return_value=(None, None)):
            client.post("/api/document/ask", json={"question": "Unrelated topic?", "doc_id": doc_id})
            assert general_fallback.get(doc_id, {}).get("awaiting") is True

        with patch("routes.ask_routes.retrieve_context", return_value=("Doc answer context", None)) as mock_ret, \
             patch("routes.ask_routes.generate_answer_from_context", return_value="Document answer.") as mock_llm:
            resp = client.post("/api/document/ask", json={"question": "Explain section 2", "doc_id": doc_id})
            assert resp.status_code == 200
            assert "Document answer." in resp.get_json()["answer"]
            assert general_fallback.get(doc_id, {}).get("awaiting") is False
            mock_ret.assert_called_once()
            mock_llm.assert_called_once()
