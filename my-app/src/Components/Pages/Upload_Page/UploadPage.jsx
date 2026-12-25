import React, { useCallback, useEffect, useRef, useState } from "react";
import "./UploadPage.css";
import { useToast } from "../../Toast/ToastContext";
import { MAX_UPLOAD_SIZE_MB } from "../../../config";

import History from "../../History";
import Preview from "../../Preview";
import Chat from "../../Chat";

import useUploadUIState from "./useUploadUIState";
import useUploadSelection from "./useUploadSelection";
import useUploadHistory from "./useUploadHistory";
import useUploadChat from "./useUploadChat";

import {
  getDocumentStatus,
  retryDocumentIndexing,
  submitDocumentConsent,
  uploadBatchDocuments,
  uploadSingleDocument,
} from "../../../Services/DocumentService";

import { formatBytes } from "./fileHelpers";

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 3 * 60 * 1000;

function formatSensitiveSummary(summary) {
  if (!summary || typeof summary !== "object") return [];
  return Object.entries(summary)
    .filter(([, count]) => Number(count) > 0)
    .map(([key, count]) => `${key.replace(/_/g, " ")}: ${count}`);
}

function resolveDocId(doc) {
  return doc?.documentId || doc?._id || doc?.id || null;
}

const UploadPage = () => {
  const { showToast } = useToast();
  const [currentDoc, setCurrentDoc] = useState(null);
  const [, setUploaded] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingDoc, setPendingDoc] = useState(null);
  const [isActionPending, setIsActionPending] = useState(false);
  const pollStartRef = useRef(null);
  const pendingDocRef = useRef(null);
  pendingDocRef.current = pendingDoc;
  const selectHistoryItemRef = useRef(null);

  const {
    isHistoryOpen,
    setIsHistoryOpen,
    isPreviewOpen,
    setIsPreviewOpen,
    previewWidth,
    setPreviewWidth,
    lastPreviewWidth,
    setLastPreviewWidth,
  } = useUploadUIState();

  const {
    file,
    files,
    fileUrl,
    isOverDrop,
    fileInputRef,
    handleFileChange,
    clearSelectedFiles,
    removeSelectedFile,
    onDragOver,
    onDragLeave,
    onDrop,
    selectFile,
  } = useUploadSelection(showToast);

  const {
    chat,
    setChat,
    chatInput,
    setChatInput,
    isTyping,
    sendMessageHandler,
    clearChat,
    summarizeSelectionHandler,
  } = useUploadChat(showToast, currentDoc);

  const handleUnfinishedSelect = useCallback((item) => {
    pollStartRef.current = Date.now();
    setPendingDoc({
      documentId: resolveDocId(item),
      name: item.name,
      type: item.type,
      size: item.size,
      status: item.processingStatus || "queued",
      error: item.processingError || "",
      sensitiveSummary: item.sensitiveSummary || null,
      consentDeclined: false,
      timedOut: false,
    });
  }, []);

  const handleNewUpload = useCallback(() => {
    setCurrentDoc(null);
    setUploaded(false);
    setIsPreviewOpen(false);
    setChat([]);
    clearSelectedFiles();
    setPendingDoc(null);
    if (window.innerWidth <= 768) {
      setIsHistoryOpen(false);
    }
  }, [setIsPreviewOpen, setChat, clearSelectedFiles, setIsHistoryOpen]);

  const {
    history,
    fetchHistory,
    removeHistoryItem,
    renameHistoryItem,
    handlePinToggle,
    selectHistoryItem,
    previewHistoryItem,
  } = useUploadHistory(showToast, {
    setCurrentDoc,
    setUploaded,
    selectFile,
    setChat,
    setIsPreviewOpen,
    onUnfinishedSelect: handleUnfinishedSelect,
  });

  selectHistoryItemRef.current = selectHistoryItem;

  const hasActiveDocument = !!currentDoc;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("mobile-chat-active", hasActiveDocument);
    return () => {
      document.body.classList.remove("mobile-chat-active");
    };
  }, [hasActiveDocument]);

  const pendingDocId = pendingDoc?.documentId || null;
  const pendingStatus = pendingDoc?.status || null;
  const pendingTimedOut = !!pendingDoc?.timedOut;
  const pendingConsentDeclined = !!pendingDoc?.consentDeclined;

  useEffect(() => {
    if (!pendingDocId || pendingStatus !== "ready") return undefined;

    let cancelled = false;
    fetchHistory();
    const timerId = setTimeout(() => {
      if (cancelled) return;
      const latest = pendingDocRef.current;
      setPendingDoc(null);
      selectHistoryItemRef.current?.({
        ...(latest || {}),
        documentId: pendingDocId,
        processingStatus: "done",
      });
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [pendingDocId, pendingStatus, fetchHistory]);

  useEffect(() => {
    const shouldPoll =
      !!pendingDocId &&
      (pendingStatus === "queued" || pendingStatus === "indexing") &&
      !pendingTimedOut &&
      !pendingConsentDeclined;

    if (!shouldPoll) return undefined;

    let cancelled = false;
    if (!pollStartRef.current) {
      pollStartRef.current = Date.now();
    }

    const pollStatus = async () => {
      if (cancelled) return;

      if (Date.now() - pollStartRef.current >= POLL_TIMEOUT_MS) {
        setPendingDoc((prev) =>
          prev && prev.documentId === pendingDocId ? { ...prev, timedOut: true } : prev
        );
        fetchHistory();
        return;
      }

      try {
        const res = await getDocumentStatus(pendingDocId);
        if (cancelled) return;

        const nextStatus = res?.processingStatus || "queued";

        if (nextStatus === "done") {
          setPendingDoc((prev) =>
            prev && prev.documentId === pendingDocId ? { ...prev, status: "ready", error: "" } : prev
          );
        } else if (nextStatus === "awaiting-consent") {
          setPendingDoc((prev) =>
            prev && prev.documentId === pendingDocId
              ? {
                  ...prev,
                  status: "awaiting-consent",
                  sensitiveSummary: res?.sensitiveSummary || null,
                  consentDeclined: false,
                }
              : prev
          );
          fetchHistory();
        } else if (nextStatus === "failed") {
          setPendingDoc((prev) =>
            prev && prev.documentId === pendingDocId
              ? {
                  ...prev,
                  status: "failed",
                  error: res?.processingError || "Document indexing failed.",
                }
              : prev
          );
          fetchHistory();
        } else if (nextStatus !== pendingStatus) {
          setPendingDoc((prev) =>
            prev && prev.documentId === pendingDocId ? { ...prev, status: nextStatus } : prev
          );
        }
      } catch (err) {
        if (!cancelled) {
          setPendingDoc((prev) =>
            prev && prev.documentId === pendingDocId
              ? { ...prev, status: "failed", error: err?.message || "Failed to check indexing status." }
              : prev
          );
        }
      }
    };

    const intervalId = setInterval(pollStatus, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [pendingDocId, pendingStatus, pendingTimedOut, pendingConsentDeclined, fetchHistory]);

  const handleConsentDecision = async (consent) => {
    if (!pendingDoc?.documentId || isActionPending) return;
    setIsActionPending(true);
    try {
      await submitDocumentConsent(pendingDoc.documentId, consent);
      if (consent) {
        pollStartRef.current = Date.now();
        setPendingDoc((prev) =>
          prev
            ? {
                ...prev,
                status: "indexing",
                consentDeclined: false,
                timedOut: false,
                error: "",
              }
            : null
        );
      } else {
        setPendingDoc((prev) =>
          prev ? { ...prev, consentDeclined: true } : null
        );
      }
      await fetchHistory();
    } catch (err) {
      showToast?.(err.message || "Failed to submit consent", { type: "error" });
    } finally {
      setIsActionPending(false);
    }
  };

  const handleRetryIndexing = async () => {
    if (!pendingDoc?.documentId || isActionPending) return;
    setIsActionPending(true);
    try {
      await retryDocumentIndexing(pendingDoc.documentId);
      pollStartRef.current = Date.now();
      setPendingDoc((prev) =>
        prev
          ? { ...prev, status: "queued", error: "", timedOut: false, consentDeclined: false }
          : null
      );
      await fetchHistory();
    } catch (err) {
      showToast?.(err.message || "Failed to restart indexing", { type: "error" });
    } finally {
      setIsActionPending(false);
    }
  };

  const handleDeletePending = async () => {
    if (!pendingDoc?.documentId || isActionPending) return;
    setIsActionPending(true);
    try {
      await removeHistoryItem(pendingDoc.documentId, currentDoc);
      setPendingDoc(null);
    } finally {
      setIsActionPending(false);
    }
  };

  const handleUpload = async () => {
    const selected = files.length ? files : file ? [file] : [];

    if (!selected.length) {
      showToast?.("Please select file(s) first", { type: "warning" });
      return;
    }

    setIsUploading(true);
    const useBatch = selected.length > 1;

    try {
      const res = useBatch
        ? await uploadBatchDocuments(selected)
        : await uploadSingleDocument(selected[0]);

      const data = await res.json();

      if (res.status === 409 && data.duplicate) {
        let message = data.message || "This file is already being processed.";
        if (data.existingName && data.processingTimeMinutes !== undefined) {
          message = `"${data.existingName}" is ${data.status} (${data.processingTimeMinutes} min). Please wait.`;
        }

        showToast?.(message, { type: "warning" });

        if (data.existingDocumentId) {
          await fetchHistory();
          if (data.status === "done") {
            selectHistoryItem({
              id: data.existingDocId || data.existingDocumentId,
              documentId: data.existingDocumentId,
              name: data.existingName,
              processingStatus: "done",
            });
          } else {
            pollStartRef.current = Date.now();
            setPendingDoc({
              documentId: data.existingDocumentId,
              name: data.existingName || "Document",
              status: data.status || "queued",
              error: "",
              sensitiveSummary: null,
              consentDeclined: false,
              timedOut: false,
            });
          }
        }

        return;
      }

      if (!res.ok) throw new Error(data.message || "Upload failed");

      clearSelectedFiles();
      await fetchHistory();

      if (useBatch) {
        const count = Array.isArray(data.items) ? data.items.length : selected.length;
        showToast?.(`Uploaded ${count} file(s). Preparing in background.`, { type: "success" });
      } else {
        const f0 = selected[0];
        pollStartRef.current = Date.now();
        setPendingDoc({
          documentId: data.documentId,
          name: f0.name,
          type: f0.type,
          size: f0.size,
          status: data.processingStatus || "queued",
          error: "",
          sensitiveSummary: null,
          consentDeclined: false,
          timedOut: false,
        });
      }
    } catch (err) {
      showToast?.(err.message, { type: "error" });
    } finally {
      setIsUploading(false);
    }
  };

  const getFileIcon = (fileName) => {
    const ext = fileName.split('.').pop().toLowerCase();
    if (ext === 'pdf') {
      return (
        <div className="file-icon-wrapper-type pdf-type">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6z" />
            <path d="M14 2v6h6" />
            <line x1="8" y1="10" x2="14" y2="10" strokeWidth="1.5" />
            <line x1="8" y1="13" x2="16" y2="13" strokeWidth="1.5" />
            <line x1="8" y1="16" x2="12" y2="16" strokeWidth="1.5" />
          </svg>
        </div>
      );
    }
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
      return (
        <div className="file-icon-wrapper-type excel-type">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6z" />
            <path d="M14 2v6h6" />
            <rect x="7" y="11" width="10" height="7" rx="1" strokeWidth="1.5" />
            <line x1="12" y1="11" x2="12" y2="18" strokeWidth="1" />
            <line x1="7" y1="14" x2="17" y2="14" strokeWidth="1" />
          </svg>
        </div>
      );
    }
    if (ext === 'doc' || ext === 'docx') {
      return (
        <div className="file-icon-wrapper-type doc-type">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6z" />
            <path d="M14 2v6h6" />
            <line x1="8" y1="12" x2="16" y2="12" strokeWidth="1.5" />
            <line x1="8" y1="15" x2="14" y2="15" strokeWidth="1.5" />
          </svg>
        </div>
      );
    }
    if (ext === 'txt') {
      return (
        <div className="file-icon-wrapper-type generic-type">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6z" />
            <path d="M14 2v6h6" />
            <line x1="8" y1="10" x2="14" y2="10" strokeWidth="1.5" />
            <line x1="8" y1="13" x2="16" y2="13" strokeWidth="1.5" />
            <line x1="8" y1="16" x2="12" y2="16" strokeWidth="1.5" />
          </svg>
        </div>
      );
    }
    // Default text/generic type
    return (
      <div className="file-icon-wrapper-type generic-type">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6z" />
          <path d="M14 2v6h6" />
        </svg>
      </div>
    );
  };

  return (
    <div className={`upload-container-dark ${hasActiveDocument ? "three-cols" : "two-cols"}`}>
      <History
        history={history}
        isOpen={isHistoryOpen}
        activeId={resolveDocId(currentDoc)}
        onToggle={() => setIsHistoryOpen(!isHistoryOpen)}
        onNewUpload={hasActiveDocument ? handleNewUpload : null}
        onSelect={(item) => {
          if (window.innerWidth <= 768) setIsHistoryOpen(false);
          selectHistoryItem(item);
        }}
        onPreview={(item) => {
          setIsHistoryOpen(false);
          previewHistoryItem(item);
        }}
        onRemove={(id) => removeHistoryItem(id, currentDoc)}
        onRename={renameHistoryItem}
        onPinToggle={handlePinToggle}
        formatBytes={formatBytes}
      />

      <div className={`right-section ${isHistoryOpen ? "" : "full-width"}`}>
        {!hasActiveDocument ? (
          <div className="upload-section">
            <h1 className="upload-title">UPLOAD YOUR <span className="title-accent">DOCUMENT</span></h1>

            <div
              className={`upload-box ${isOverDrop ? "drag-over" : ""}`}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              {isUploading ? (
                <div className="upload-status-panel" role="status" aria-live="polite">
                  <div className="upload-status-spinner" aria-hidden="true" />
                  <h3 className="upload-status-heading">Uploading</h3>
                  <p className="upload-status-subtext">Sending your document securely...</p>
                </div>
              ) : pendingDoc ? (
                <div className="upload-status-panel" role="status" aria-live="polite">
                  <div className="upload-status-file">{pendingDoc.name}</div>
                  {pendingDoc.consentDeclined ? (
                    <>
                      <h3 className="upload-status-heading">File wasn&apos;t indexed</h3>
                      <p className="upload-status-subtext">
                        Consent was declined, so this file was not indexed for chat.
                      </p>
                      <div className="upload-status-actions">
                        <button
                          type="button"
                          className="upload-status-btn danger"
                          onClick={handleDeletePending}
                          disabled={isActionPending}
                        >
                          {isActionPending ? "Deleting..." : "Delete file"}
                        </button>
                        <button
                          type="button"
                          className="upload-status-btn secondary"
                          onClick={() => setPendingDoc(null)}
                          disabled={isActionPending}
                        >
                          Dismiss
                        </button>
                      </div>
                    </>
                  ) : pendingDoc.timedOut ? (
                    <>
                      <h3 className="upload-status-heading">Taking longer than expected</h3>
                      <p className="upload-status-subtext">
                        Your document is still being prepared in the background. You can leave this screen and open it from history once ready.
                      </p>
                      <div className="upload-status-actions">
                        <button
                          type="button"
                          className="upload-status-btn primary"
                          onClick={() => setPendingDoc(null)}
                        >
                          Leave
                        </button>
                      </div>
                    </>
                  ) : pendingDoc.status === "failed" ? (
                    <>
                      <h3 className="upload-status-heading error">Indexing failed</h3>
                      <p className="upload-status-subtext">
                        {pendingDoc.error || "An error occurred while preparing this document."}
                      </p>
                      <div className="upload-status-actions">
                        <button
                          type="button"
                          className="upload-status-btn primary"
                          onClick={handleRetryIndexing}
                          disabled={isActionPending}
                        >
                          {isActionPending ? "Restarting..." : "Try again"}
                        </button>
                        <button
                          type="button"
                          className="upload-status-btn secondary"
                          onClick={() => setPendingDoc(null)}
                          disabled={isActionPending}
                        >
                          Dismiss
                        </button>
                      </div>
                    </>
                  ) : pendingDoc.status === "ready" ? (
                    <>
                      <h3 className="upload-status-heading ready">Ready</h3>
                      <p className="upload-status-subtext">Opening preview and chat...</p>
                    </>
                  ) : (
                    <>
                      <div className="upload-status-spinner" aria-hidden="true" />
                      <h3 className="upload-status-heading">Preparing your document</h3>
                      <p className="upload-status-subtext">
                        Scanning and indexing content so chat is accurate...
                      </p>
                    </>
                  )}
                </div>
              ) : files.length === 0 ? (
                <>
                  <div className="upload-icon-container">
                    <div className="upload-icon-circle">
                      <svg className="upload-doc-svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="12" y1="18" x2="12" y2="12" />
                        <polyline points="9 15 12 12 15 15" />
                      </svg>
                    </div>
                  </div>
                  
                  <h3 className="upload-prompt">Click or drag files to this area to upload</h3>
                  <p className="upload-warning">
                    Support for single or bulk upload of document files. Sensitive data is scanned and flagged automatically.
                  </p>
                  
                  <div className="upload-badges-row">
                    <span className="file-badge">PDF</span>
                    <span className="file-badge">DOCX</span>
                    <span className="file-badge">TXT</span>
                    <span className="file-badge">CSV</span>
                    <span className="file-badge">XLSX</span>
                  </div>
                  
                  <div className="file-input-wrapper-premium">
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.txt,.csv,.xlsx"
                      onChange={handleFileChange}
                      className="file-input-premium"
                      id="file-upload"
                      ref={fileInputRef}
                    />
                    <label htmlFor="file-upload" className="choose-files-btn">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 8 }}>
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                      </svg>
                      <span className="choose-files-text">CHOOSE FILES</span>
                    </label>
                  </div>

                  <p className="mobile-upload-formats">
                    PDF, DOCX, TXT, CSV, XLSX · up to {MAX_UPLOAD_SIZE_MB}MB
                  </p>
                  <p className="mobile-upload-privacy">
                    Files are checked for sensitive data.
                  </p>
                  
                  <p className="max-size-hint">MAXIMUM FILE SIZE: {MAX_UPLOAD_SIZE_MB}MB</p>
                </>
              ) : (
                <>
                  <div className="upload-selected-container">
                    <h3 className="selected-title">Selected Document{files.length > 1 ? "s" : ""}</h3>
                    
                    {files.length === 1 ? (
                      <div className="file-info-simple-premium">
                        {getFileIcon(files[0].name)}
                        <span className="file-name-premium">{files[0].name}</span>
                        <span className="file-size-premium">{formatBytes(files[0].size)}</span>
                        <button
                          type="button"
                          className="remove-file-premium"
                          aria-label="Remove selected file"
                          onClick={clearSelectedFiles}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <div className="file-list-wrapper-premium">
                        <div className="file-list-premium">
                          {files.map((f) => {
                            const key = `${f.name}|${f.size}|${f.lastModified}`;
                            return (
                              <div className="file-chip-premium" key={key} title={f.name}>
                                {getFileIcon(f.name)}
                                <span className="chip-name-premium">{f.name}</span>
                                <span className="chip-size-premium">{formatBytes(f.size)}</span>
                                <button
                                  type="button"
                                  className="chip-remove-premium"
                                  aria-label={`Remove ${f.name}`}
                                  onClick={() => removeSelectedFile(key)}
                                >
                                  ×
                                </button>
                              </div>
                            );
                          })}
                        </div>
                        <div className="file-summary-premium">
                          <span>{files.length} files selected • {formatBytes(files.reduce((s, f) => s + f.size, 0))}</span>
                          <button
                            type="button"
                            className="file-summary-clear-premium"
                            onClick={clearSelectedFiles}
                            aria-label="Clear all files"
                          >
                            Clear all
                          </button>
                        </div>
                      </div>
                    )}
                    
                    <div className="upload-actions-premium">
                      <button
                        className="upload-button-premium"
                        onClick={handleUpload}
                        disabled={isUploading}
                      >
                        {isUploading ? "UPLOADING..." : files.length > 1 ? "UPLOAD ALL" : "UPLOAD"}
                      </button>
                      
                      {!isUploading && (
                        <div className="add-more-wrapper">
                          <input
                            type="file"
                            multiple
                            accept=".pdf,.doc,.docx,.txt,.csv,.xlsx"
                            onChange={handleFileChange}
                            className="file-input-premium"
                            id="file-upload-more"
                            ref={fileInputRef}
                          />
                          <label htmlFor="file-upload-more" className="add-more-label">
                            + Add More Files
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="upload-features-grid">
              <div className="feature-card">
                <div className="feature-icon-wrapper">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                  </svg>
                </div>
                <div className="feature-info">
                  <h3>AI STUDY ASSISTANT</h3>
                  <p>Ask questions, generate quizzes, create flashcards, and summarize any document instantly.</p>
                </div>
              </div>
              
              <div className="feature-card">
                <div className="feature-icon-wrapper">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <div className="feature-info">
                  <h3>SECURE PROCESSING</h3>
                  <p>Your documents are processed securely and handled with privacy in mind.</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="three-cols-container">
            <Preview
              file={file}
              fileUrl={fileUrl}
              isOpen={isPreviewOpen}
              previewWidth={previewWidth}
              lastPreviewWidth={lastPreviewWidth}
              setPreviewWidth={setPreviewWidth}
              setLastPreviewWidth={setLastPreviewWidth}
              setIsPreviewOpen={setIsPreviewOpen}
              onMobileBack={() => {
                if (currentDoc?.processingStatus && currentDoc.processingStatus !== "done") {
                  selectHistoryItem(currentDoc);
                } else {
                  setIsPreviewOpen(false);
                }
              }}
              documentId={resolveDocId(currentDoc)}
              filename={currentDoc?.name}
              onTextSaved={fetchHistory}
              onSummarizeSelection={summarizeSelectionHandler}
            />

            <Chat
              chat={chat}
              setChat={setChat}
              chatInput={chatInput}
              setChatInput={setChatInput}
              sendMessage={sendMessageHandler}
              clearChat={clearChat}
              isTyping={isTyping}
              documentId={resolveDocId(currentDoc)}
              documentName={currentDoc?.name}
              onOpenHistory={() => setIsHistoryOpen(true)}
            />
          </div>
        )}
      </div>
      {pendingDoc?.status === "awaiting-consent" && !pendingDoc?.consentDeclined && (
        <div className="consent-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="consent-modal-title">
          <div className="consent-modal-popup">
            <h3 id="consent-modal-title" className="consent-modal-title">
              Sensitive data detected
            </h3>
            <p className="consent-modal-text">
              <strong>{pendingDoc.name}</strong> may contain sensitive information. Confirm if you want to proceed with indexing it for AI chat.
            </p>
            {formatSensitiveSummary(pendingDoc.sensitiveSummary).length > 0 && (
              <div className="consent-summary-badges">
                {formatSensitiveSummary(pendingDoc.sensitiveSummary).map((label) => (
                  <span key={label} className="consent-summary-badge">{label}</span>
                ))}
              </div>
            )}
            <div className="consent-modal-actions">
              <button
                type="button"
                className="upload-status-btn secondary"
                onClick={() => handleConsentDecision(false)}
                disabled={isActionPending}
              >
                Decline
              </button>
              <button
                type="button"
                className="upload-status-btn primary"
                onClick={() => handleConsentDecision(true)}
                disabled={isActionPending}
              >
                {isActionPending ? "Confirming..." : "Confirm & Index"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UploadPage;
