import pytest
from services.document_service import (
    ConsentRequiredError,
    DocumentService,
    MetadataUnavailableError,
    extract_headings_from_text,
)


class MockCollection:
    def __init__(self, documents_return=None, metadatas_return=None, ids_return=None):
        self.documents_return = documents_return or ["Chunk 1 content", "Chunk 2 content"]
        self.metadatas_return = metadatas_return
        self.ids_return = ids_return
        self.calls = []

    def get(self, where=None, include=None, limit=500, offset=0):
        self.calls.append({"where": where, "limit": limit, "offset": offset})
        docs = self.documents_return[offset : offset + limit]
        res = {"documents": docs}
        if self.metadatas_return is not None:
            res["metadatas"] = self.metadatas_return[offset : offset + limit]
        if self.ids_return is not None:
            res["ids"] = self.ids_return[offset : offset + limit]
        return res


_OK_META = lambda doc_id: {"sensitiveFound": False, "consentConfirmed": False}


def test_get_context_empty_doc_id():
    service = DocumentService(fetch_doc_meta=_OK_META, get_index_state=lambda _: {})
    assert service.get_context("") == ""
    assert service.get_context(None) == ""


def test_get_context_indexed_document():
    mock_collection = MockCollection(["Paragraph 1", "Paragraph 2"])
    has_index = lambda doc_id: True

    service = DocumentService(
        collection=mock_collection,
        has_index=has_index,
        fetch_doc_meta=_OK_META,
        get_index_state=lambda _: {"activeVersion": None},
    )

    context = service.get_context("doc_123")
    assert context == "Paragraph 1\n\nParagraph 2"


def test_get_context_fallback_to_node():
    has_index = lambda doc_id: False

    def mock_fetch_doc_from_node(doc_id):
        return True, "test.pdf", "application/pdf", b"fake bytes"

    def mock_extract_text_for_mimetype(filename, mimetype, data_bytes):
        return "Extracted raw PDF content"

    service = DocumentService(
        has_index=has_index,
        fetch_doc_from_node=mock_fetch_doc_from_node,
        extract_text_for_mimetype=mock_extract_text_for_mimetype,
        fetch_doc_meta=_OK_META,
        get_index_state=lambda _: {"activeVersion": None},
    )

    context = service.get_context("doc_456")
    assert context == "Extracted raw PDF content"


def test_get_context_consent_gate_and_metadata_unavailable():
    called = {"node": False}

    def mock_fetch_doc(doc_id):
        called["node"] = True
        return True, "a.txt", "text/plain", b"secret"

    service_refused = DocumentService(
        fetch_doc_from_node=mock_fetch_doc,
        extract_text_for_mimetype=lambda *a: "secret",
        fetch_doc_meta=lambda _: {"sensitiveFound": True, "consentConfirmed": False},
        get_index_state=lambda _: {},
    )
    with pytest.raises(ConsentRequiredError):
        service_refused.get_context("doc_pii")
    assert called["node"] is False

    service_unavail = DocumentService(
        fetch_doc_from_node=mock_fetch_doc,
        extract_text_for_mimetype=lambda *a: "secret",
        fetch_doc_meta=lambda _: None,
        get_index_state=lambda _: {},
    )
    with pytest.raises(MetadataUnavailableError):
        service_unavail.get_context("doc_pii")
    assert called["node"] is False

    service_allowed = DocumentService(
        fetch_doc_from_node=mock_fetch_doc,
        extract_text_for_mimetype=lambda *a: "secret",
        fetch_doc_meta=lambda _: {"sensitiveFound": True, "consentConfirmed": True},
        get_index_state=lambda _: {},
    )
    assert service_allowed.get_context("doc_pii") == "secret"


def test_get_context_two_index_versions_and_no_mixing():
    mock_collection = MockCollection(
        documents_return=["Old v1", "Active v2", "Other v3"],
        metadatas_return=[
            {"doc_id": "doc_v", "index_version": "v1", "chunk_index": 0},
            {"doc_id": "doc_v", "index_version": "v2", "chunk_index": 0},
            {"doc_id": "doc_v", "index_version": "v3", "chunk_index": 0},
        ],
    )
    service = DocumentService(
        collection=mock_collection,
        has_index=lambda _: True,
        fetch_doc_meta=_OK_META,
        get_index_state=lambda _: {"activeVersion": "v2"},
    )
    assert service.get_context("doc_v") == "Active v2"

    # Active version returns no chunks -> must not mix in v1/v3
    empty_active = DocumentService(
        collection=mock_collection,
        has_index=lambda _: True,
        fetch_doc_meta=_OK_META,
        get_index_state=lambda _: {"activeVersion": "v99"},
    )
    assert empty_active.get_context("doc_v") == ""


def test_get_context_numeric_chunk_order_past_10():
    # Out-of-order chunks including 2 and 10 (lexical sort would put 10 before 2)
    mock_collection = MockCollection(
        documents_return=["Chunk 10", "Chunk 2", "Chunk 1", "Chunk 11"],
        metadatas_return=[
            {"doc_id": "doc_ord", "index_version": "v1", "chunk_index": 10},
            {"doc_id": "doc_ord", "index_version": "v1", "chunk_index": 2},
            {"doc_id": "doc_ord", "index_version": "v1", "chunk_index": 1},
            {"doc_id": "doc_ord", "index_version": "v1", "chunk_index": 11},
        ],
    )
    service = DocumentService(
        collection=mock_collection,
        has_index=lambda _: True,
        fetch_doc_meta=_OK_META,
        get_index_state=lambda _: {"activeVersion": "v1"},
    )
    assert service.get_context("doc_ord") == "Chunk 1\n\nChunk 2\n\nChunk 10\n\nChunk 11"


def test_extract_headings_pure_function():
    text = "1. Introduction\nSome body text here.\n2. Methodology\nMore details."
    headings = extract_headings_from_text(text)
    assert "1. Introduction" in headings
    assert "2. Methodology" in headings


def test_extract_headings_numbered_sections_in_document_order():
    text = (
        "1. Overview\n"
        "Body paragraph one.\n"
        "2. Literature Survey\n"
        "Body paragraph two.\n"
        "3. Experimental Setup\n"
        "Body paragraph three.\n"
    )
    headings = extract_headings_from_text(text)
    assert headings == [
        "1. Overview",
        "2. Literature Survey",
        "3. Experimental Setup",
    ]
