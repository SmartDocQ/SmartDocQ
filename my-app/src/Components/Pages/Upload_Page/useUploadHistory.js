import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteDocument,
  downloadDocument,
  fetchDocuments,
  getDocumentStatus,
  pinDocument,
  renameDocument,
  unpinDocument,
} from "../../../Services/DocumentService";
import { fetchChatHistory } from "../../../Services/ChatService";
import { validateFilename } from "./fileHelpers";
import { mapDocumentFromApi } from "./documentMappers";

function resolveDocId(doc) {
  return doc?.documentId || doc?._id || doc?.id || null;
}

export default function useUploadHistory(showToast, setters) {
  const {
    setCurrentDoc,
    setUploaded,
    selectFile,
    setChat,
    setIsPreviewOpen,
    onUnfinishedSelect,
  } = setters;

  const [history, setHistory] = useState([]);
  const latestSelectionRef = useRef(0);

  const fetchHistory = useCallback(async () => {
    try {
      const docs = await fetchDocuments();
      setHistory(docs.map(mapDocumentFromApi));
    } catch (err) {
      showToast?.(err.message, { type: "error" });
    }
  }, [showToast]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const removeHistoryItem = async (id, currentDoc) => {
    try {
      await deleteDocument(id);

      const currentDocId = resolveDocId(currentDoc);
      if (currentDocId && currentDocId === id) {
        setChat([]);
        setCurrentDoc(null);
        setUploaded(false);
        setIsPreviewOpen(false);
      }

      showToast?.("Document deleted successfully", { type: "success" });
      fetchHistory();
    } catch (err) {
      showToast?.(err.message, { type: "error" });
    }
  };

  const renameHistoryItem = async (id, newName) => {
    try {
      if (!validateFilename(newName)) {
        showToast?.("Invalid filename.", { type: "error" });
        return;
      }

      await renameDocument(id, newName);

      setHistory((prev) =>
        prev.map((x) => (x.id === id ? { ...x, name: newName } : x))
      );
      showToast?.(`Renamed to "${newName}"`, { type: "success" });
      fetchHistory();
    } catch (err) {
      showToast?.(err.message, { type: "error" });
    }
  };

  const handlePinToggle = async (id) => {
    try {
      const item = history.find((h) => h.id === id);
      if (!item) return;
      const docId = resolveDocId(item);
      if (!docId) {
        showToast?.("Invalid document ID for pin", { type: "error" });
        return;
      }

      if (item.pinned) {
        await unpinDocument(docId);
      } else {
        await pinDocument(docId);
      }

      setHistory((prev) =>
        prev.map((x) =>
          x.id === id
            ? { ...x, pinned: !x.pinned, pinnedAt: !x.pinned ? new Date().toISOString() : null }
            : x
        )
      );

      fetchHistory();
    } catch (e) {
      showToast?.(e.message || "Failed to toggle pin", { type: "error" });
    }
  };

  const selectHistoryItem = async (item, options = {}) => {
    const {
      openPreview = typeof window !== "undefined" ? window.innerWidth > 768 : true,
      skipStatusGate = false,
    } = options;
    try {
      const selectionId = ++latestSelectionRef.current;
      const resolvedId = resolveDocId(item);
      if (!resolvedId) {
        showToast?.("Missing document ID for selection", { type: "error" });
        return;
      }

      if (!skipStatusGate && item.processingStatus && item.processingStatus !== "done") {
        const statusData = await getDocumentStatus(resolvedId);
        if (latestSelectionRef.current !== selectionId) return;
        const liveStatus = statusData?.processingStatus || item.processingStatus;
        if (liveStatus !== "done") {
          setCurrentDoc(null);
          setUploaded(false);
          setIsPreviewOpen(false);
          setChat([]);
          onUnfinishedSelect?.({
            ...item,
            documentId: resolvedId,
            processingStatus: liveStatus,
            processingError: statusData?.processingError || item.processingError || "",
            sensitiveFound: !!statusData?.sensitiveFound,
            sensitiveSummary: statusData?.sensitiveSummary || item.sensitiveSummary || null,
          });
          return;
        }
      }

      setCurrentDoc(item);
      setUploaded(true);
      setIsPreviewOpen(openPreview);
      selectFile({ name: item.name, type: "loading" });

      const isOriginallyWord =
        item.originalType === "application/msword" ||
        item.originalType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

      const isConvertedToPdf = isOriginallyWord && item.type === "application/pdf";

      if (isConvertedToPdf || item.type === "application/pdf") {
        const downloadRes = await downloadDocument(resolvedId);
        if (!downloadRes.ok) throw new Error("Failed to load PDF");

        const blob = await downloadRes.blob();
        if (latestSelectionRef.current !== selectionId) return;
        const f = new File([blob], item.name || "document.pdf", {
          type: "application/pdf",
        });
        selectFile(f);

        if (isConvertedToPdf) {
          showToast?.(`Showing converted PDF: ${item.name}`, { type: "info" });
        }
      } else {
        const ext = (item.name || "").split(".").pop().toLowerCase();
        const isDoc =
          item.type === "application/msword" ||
          ext === "doc";
        const isDocx =
          item.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          ext === "docx";

        if (isDoc || isDocx) {
          if (latestSelectionRef.current !== selectionId) return;
          selectFile({
            name: item.name,
            type:
              item.type ||
              (isDocx
                ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                : "application/msword"),
            size: item.size,
          });
        } else {
          const res = await downloadDocument(resolvedId);
          if (!res.ok) throw new Error("Failed to download document");

          const blob = await res.blob();
          if (latestSelectionRef.current !== selectionId) return;
          const f = new File([blob], item.name || "document", {
            type: item.type || blob.type || "application/octet-stream",
          });

          selectFile(f);
        }
      }

      showToast?.(`Opened ${item.name || "document"}`, { type: "info" });

      if (skipStatusGate && item.processingStatus && item.processingStatus !== "done") {
        setChat([]);
      } else {
        try {
          const data = await fetchChatHistory(resolvedId);
          if (latestSelectionRef.current !== selectionId) return;
          setChat(Array.isArray(data.messages) ? data.messages : []);
        } catch {
          setChat([]);
        }
      }
    } catch (err) {
      showToast?.(err.message, { type: "error" });
    }
  };

  const previewHistoryItem = (item) =>
    selectHistoryItem(item, { openPreview: true, skipStatusGate: true });

  return {
    history,
    setHistory,
    fetchHistory,
    removeHistoryItem,
    renameHistoryItem,
    handlePinToggle,
    selectHistoryItem,
    previewHistoryItem,
  };
}