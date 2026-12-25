"""Document-level helpers that don't belong to LLM generation or raw retrieval.
- Heading extraction from text
- Topic suggestion for a document (used by the ask greeting flow)
"""
import re
import logging

from services.retrieval_service import fetch_doc_from_node, fetch_doc_meta_from_node
from services.vector_versioning import get_index_state
from utils.extraction import extract_text_for_mimetype

logger = logging.getLogger(__name__)


class DocumentNotFoundError(Exception):
    """Raised when a requested document cannot be found in Chroma index or Node storage."""
    pass


class ConsentRequiredError(Exception):
    """Raised when sensitive document consent has not been confirmed."""
    pass


class MetadataUnavailableError(Exception):
    """Raised when authoritative document metadata cannot be retrieved from Node."""
    pass


def check_document_consent(doc_id: str, fetch_doc_meta=fetch_doc_meta_from_node) -> dict:
    """Verify consent using uncached Node metadata before reading document text."""
    if not callable(fetch_doc_meta):
        raise MetadataUnavailableError("Document metadata is unavailable. Please try again.")
    meta = fetch_doc_meta(doc_id)
    if not isinstance(meta, dict):
        raise MetadataUnavailableError("Document metadata is unavailable. Please try again.")
    if bool(meta.get("sensitiveFound")) and not bool(meta.get("consentConfirmed")):
        raise ConsentRequiredError("Consent is needed before this document can be used.")
    return meta


def _extract_chunk_order(metadata: dict | None, chunk_id: str | None, fallback: int) -> tuple[int, int]:
    """Return numeric sort key for a chunk from metadata or chunk ID."""
    if isinstance(metadata, dict):
        for key in ("chunk_index", "chunk", "order"):
            val = metadata.get(key)
            if val is not None:
                try:
                    return (int(val), fallback)
                except (TypeError, ValueError):
                    pass
    if chunk_id:
        tail = str(chunk_id).rsplit(":", 1)[-1]
        if tail.isdigit():
            return (int(tail), fallback)
    return (fallback, fallback)


class DocumentService:
    """Document service handling context loading and text extraction."""

    def __init__(
        self,
        collection=None,
        has_index=None,
        fetch_doc_from_node=None,
        extract_text_for_mimetype=None,
        fetch_doc_meta=fetch_doc_meta_from_node,
        get_index_state=get_index_state,
    ):
        self.collection = collection
        self.has_index = has_index
        self.fetch_doc_from_node = fetch_doc_from_node
        self.extract_text_for_mimetype = extract_text_for_mimetype
        self.fetch_doc_meta = fetch_doc_meta
        self.get_index_state = get_index_state

    def _fetch_all_chunks(self, where: dict) -> tuple[list[str], list[dict | None], list[str | None]]:
        """Page through Chroma collection.get() in 500-item batches."""
        page_size = 500
        offset = 0
        all_docs: list[str] = []
        all_metas: list[dict | None] = []
        all_ids: list[str | None] = []

        while True:
            try:
                res = self.collection.get(
                    where=where,
                    include=["documents", "metadatas"],
                    limit=page_size,
                    offset=offset,
                )
            except TypeError:
                # Backward compatibility for simple mock collections that don't accept offset
                res = self.collection.get(where=where, include=["documents"])
                offset = -1

            res = res or {}
            docs = res.get("documents") or []
            if docs and isinstance(docs[0], list):
                docs = docs[0]
            metas = res.get("metadatas") or []
            if metas and isinstance(metas[0], list):
                metas = metas[0]
            ids = res.get("ids") or []
            if ids and isinstance(ids[0], list):
                ids = ids[0]

            if not docs:
                break

            all_docs.extend(docs)
            for i in range(len(docs)):
                all_metas.append(metas[i] if i < len(metas) else None)
                all_ids.append(ids[i] if i < len(ids) else None)

            if offset < 0 or len(docs) < page_size:
                break
            offset += len(docs)

        return all_docs, all_metas, all_ids

    def get_context(self, doc_id: str) -> str:
        """Build context from active indexed Chroma chunks if available; else fetch raw text from Node."""
        doc_id = (doc_id or "").strip()
        if not doc_id:
            return ""

        # Enforce consent gate before reading any document text (indexed or raw fallback)
        check_document_consent(doc_id, self.fetch_doc_meta)

        context = ""
        active_version = None
        if callable(self.get_index_state):
            state = self.get_index_state(doc_id) or {}
            active_version = state.get("activeVersion")

        # Attempt 1: Fetch indexed chunks from vector database
        if self.collection:
            if active_version:
                where = {"$and": [{"doc_id": doc_id}, {"index_version": active_version}]}
                docs, metas, ids = self._fetch_all_chunks(where)
                # Filter in-memory as well in case a mock collection ignores `where`
                filtered = [
                    (docs[i], metas[i], ids[i], i)
                    for i in range(len(docs))
                    if not isinstance(metas[i], dict)
                    or metas[i].get("index_version") in (None, active_version)
                ]
                # If metadata exists and none match active_version, do not mix other versions
                if any(isinstance(m, dict) and m.get("index_version") is not None for m in metas):
                    filtered = [
                        (docs[i], metas[i], ids[i], i)
                        for i in range(len(docs))
                        if isinstance(metas[i], dict) and metas[i].get("index_version") == active_version
                    ]
                filtered.sort(key=lambda item: _extract_chunk_order(item[1], item[2], item[3]))
                if filtered:
                    context = "\n\n".join(item[0] for item in filtered)
            elif self.has_index and callable(self.has_index) and self.has_index(doc_id):
                # Legacy unversioned chunks only (exclude any chunks tagged with an index_version)
                docs, metas, ids = self._fetch_all_chunks({"doc_id": doc_id})
                filtered = [
                    (docs[i], metas[i], ids[i], i)
                    for i in range(len(docs))
                    if not isinstance(metas[i], dict) or not metas[i].get("index_version")
                ]
                filtered.sort(key=lambda item: _extract_chunk_order(item[1], item[2], item[3]))
                if filtered:
                    context = "\n\n".join(item[0] for item in filtered)

        # Attempt 2: Fallback to fetching raw file text from Node API
        # If an active_version exists but has no chunks, do not mix other Chroma versions.
        if not context and not active_version and self.fetch_doc_from_node and self.extract_text_for_mimetype:
            ok, filename, mimetype, data_bytes = self.fetch_doc_from_node(doc_id)
            if not ok:
                raise DocumentNotFoundError(filename or f"Document {doc_id} not found")
            if data_bytes:
                context = self.extract_text_for_mimetype(filename, mimetype, data_bytes)

        return (context or "").strip()


GENERIC_TOPICS = [
    "Introduction", "Overview", "Summary", "Background", "Objectives",
    "Methodology", "Approach", "Results", "Discussion", "Conclusion",
    "Features", "Requirements", "Limitations", "Future Work",
]

_KEYWORD_SET = {k.lower() for k in GENERIC_TOPICS}
_KEYWORD_PAT = re.compile(r"\b(" + "|".join(re.escape(k) for k in _KEYWORD_SET) + r")\b")
_NUM_PAT = re.compile(r"^\d+(?:\.\d+){0,3}\.?\s+.{3,80}$")


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.lower().strip(" :.-"))


def extract_headings_from_text(text: str, limit: int = 6) -> list:
    if not text:
        return []

    candidates = []
    seen: set = set()

    for ln in (l.strip() for l in text.splitlines()):
        if not ln or len(ln) > 100:
            continue

        low = ln.lower()

        alpha_ratio = sum(c.isalpha() for c in ln) / max(len(ln), 1)
        is_upperish = ln.upper() == ln and alpha_ratio > 0.6

        ends_colon = ln.endswith(":") and 3 <= len(ln) <= 80
        looks_numbered = bool(_NUM_PAT.match(ln))
        has_keyword = bool(_KEYWORD_PAT.search(low))

        words = ln.split()

        # tighter short_title heuristic
        short_title = (
            1 <= len(words) <= 5
            and ln[0].isupper()
            and ln[-1] not in ".?!"
        )

        score = 0
        score += 2 if looks_numbered else 0
        score += 2 if is_upperish else 0
        score += 1 if ends_colon else 0
        score += 2 if has_keyword else 0
        score += 1 if short_title else 0

        if score >= 2:
            key = _norm(ln)
            if key not in seen:
                seen.add(key)
                candidates.append(ln.strip().rstrip(": ."))
                if len(candidates) >= limit:
                    break

    return candidates


def suggest_topics_for_doc(doc_id: str) -> list:
    try:
        check_document_consent(doc_id, fetch_doc_meta_from_node)
    except (ConsentRequiredError, MetadataUnavailableError):
        return GENERIC_TOPICS[:6]

    try:
        ok, filename, mimetype, data_bytes = fetch_doc_from_node(doc_id)
        if not ok:
            return GENERIC_TOPICS[:6]

        text = extract_text_for_mimetype(
            filename or "document",
            mimetype or "",
            data_bytes or b""
        )

        heads = extract_headings_from_text(text, limit=6)
        return heads if heads else GENERIC_TOPICS[:6]

    except Exception as e:
        logger.warning(
            "[DocumentService] Failed to fetch topics for %s: %s",
            doc_id,
            e
        )
        return GENERIC_TOPICS[:6]