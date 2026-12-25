import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { renderAsync } from "docx-preview";
import { useToast } from "./Toast/ToastContext";
import { apiFetch } from "../config";
import { downloadDocument } from "../Services/DocumentService";
import SpreadsheetPreview from "./SpreadsheetPreview";
import "./Preview.css";

const Preview = ({
  file,
  fileUrl,
  isOpen,
  previewWidth,
  lastPreviewWidth,
  setPreviewWidth,
  setLastPreviewWidth,
  setIsPreviewOpen,
  onMobileBack = null,
  documentId,
  filename,
  onTextSaved,
  onSummarizeSelection,
}) => {
  const previewRef = useRef(null);
  const [selUI, setSelUI] = useState({ visible: false, text: "", rect: null });
  const toolbarRef = useRef(null);
  const [toolbarPos, setToolbarPos] = useState({ left: 12, top: 12 });
  const [fadingOut, setFadingOut] = useState(false);
  const [justShown, setJustShown] = useState(false);
  const [lastEditEnd, setLastEditEnd] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= 768 : false
  );
  const [mobileDownloading, setMobileDownloading] = useState(false);
  const dragStartedInPreview = useRef(false);
  const { showToast } = useToast();

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 768px)");
    const update = () => setIsMobile(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  useEffect(() => {
    if (!isMobile || !isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isMobile, isOpen]);

  const handleMobileDownload = async () => {
    setMobileDownloading(true);
    try {
      await triggerFileDownload(documentId, file, fileUrl, filename || file?.name, showToast);
    } finally {
      setMobileDownloading(false);
    }
  };

  // Handle keyboard shortcut for toggling preview panel
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        if (isOpen) {
          setLastPreviewWidth(previewWidth);
          setIsPreviewOpen(false);
        } else {
          setIsPreviewOpen(true);
          setPreviewWidth(lastPreviewWidth ?? 40);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, previewWidth, lastPreviewWidth, setPreviewWidth, setLastPreviewWidth, setIsPreviewOpen]);

  const handleToggle = () => {
    if (isOpen) {
      setLastPreviewWidth(previewWidth);
      setIsPreviewOpen(false);
    } else {
      setIsPreviewOpen(true);
      setPreviewWidth(lastPreviewWidth ?? 40);
    }
  };

  // Show floating summarize toolbar when user selects text within the preview panel
  useEffect(() => {
    const onMouseDownCapture = (e) => {
      // track whether selection started inside preview (not inside editor)
      try {
        const t = e.target;
        const inEditor = t && t.closest && t.closest('.txt-editor');
        dragStartedInPreview.current = !!(previewRef.current && previewRef.current.contains(t) && !inEditor);
      } catch (_) {
        dragStartedInPreview.current = false;
      }
    };

    const onMouseUp = () => {
      try {
        // Suppress while editing or just after leaving editor to avoid flicker
        const ae = document.activeElement;
        if (ae && ae.classList && ae.classList.contains('txt-editor')) {
          setSelUI({ visible: false, text: "", rect: null });
          return;
        }
        if (Date.now() - lastEditEnd < 250) {
          setSelUI({ visible: false, text: "", rect: null });
          return;
        }
        if (!dragStartedInPreview.current) {
          setSelUI({ visible: false, text: "", rect: null });
          return;
        }
        const sel = window.getSelection && window.getSelection();
        const text = sel ? String(sel.toString() || "").trim() : "";
        if (!text) {
          setSelUI({ visible: false, text: "", rect: null });
          return;
        }
        if (!sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const node = range.commonAncestorContainer && (range.commonAncestorContainer.nodeType === 1
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentNode);
        // Ignore if selection is inside the text editor
        try {
          if (node && typeof node.closest === 'function') {
            const inEditor = node.closest('.txt-editor');
            if (inEditor) {
              setSelUI({ visible: false, text: "", rect: null });
              return;
            }
          }
        } catch (_) { /* ignore */ }
        if (previewRef.current && node && previewRef.current.contains(node)) {
          setSelUI({
            visible: true,
            text,
            rect: { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
          });
          setJustShown(true);
          setFadingOut(false);
          setTimeout(() => setJustShown(false), 20);
        } else {
          setSelUI({ visible: false, text: "", rect: null });
        }
      } catch (_) {
        setSelUI({ visible: false, text: "", rect: null });
      } finally {
        dragStartedInPreview.current = false;
      }
    };

    const onScrollOrResize = () => setSelUI(prev => ({ ...prev, visible: false }));

    const onMouseDown = (e) => {
      if (!selUI.visible) return;
      if (toolbarRef.current && toolbarRef.current.contains(e.target)) return;
      if (selUI.rect) {
        const pad = 3;
        const { left, top, right, bottom } = selUI.rect;
        if (e.clientX >= left - pad && e.clientX <= right + pad && e.clientY >= top - pad && e.clientY <= bottom + pad) {
          return;
        }
      }
      setFadingOut(true);
      // Clear the browser text selection immediately so onMouseUp won't re-open the popup
      try {
        const s = window.getSelection && window.getSelection();
        if (s && s.removeAllRanges) s.removeAllRanges();
      } catch (_) { /* ignore */ }
      setTimeout(() => setSelUI({ visible: false, text: "", rect: null }), 160);
    };

    const onFocusIn = (e) => {
      try {
        const t = e.target;
        if (t && t.classList && t.classList.contains('txt-editor')) {
          // entering edit mode; track via timestamp on blur
        }
      } catch (_) {}
    };
    const onFocusOut = (e) => {
      try {
        const t = e.target;
        if (t && t.classList && t.classList.contains('txt-editor')) {
          setLastEditEnd(Date.now());
        }
      } catch (_) {}
    };

    document.addEventListener('mousedown', onMouseDownCapture, true);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onMouseDownCapture, true);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [selUI.visible, selUI.rect, lastEditEnd]);

  // Recalculate toolbar position when selection changes or toolbar mounts
  useEffect(() => {
    if (!selUI.visible || !selUI.rect) return;
    const margin = 8;
    const tw = (toolbarRef.current?.offsetWidth) || 160;
    const th = (toolbarRef.current?.offsetHeight) || 36;
    // Prefer placing above the selection; if not enough room, place below
    let top = selUI.rect.top - th - margin;
    if (top < margin) top = selUI.rect.bottom + margin;
    // Center horizontally over the selection and clamp to viewport
    let left = selUI.rect.left + (selUI.rect.width / 2) - (tw / 2);
    left = Math.max(margin, Math.min(window.innerWidth - tw - margin, left));
    setToolbarPos({ left, top });
  }, [selUI.visible, selUI.rect]);

  const panelNode = (
    <div
      className={`preview-section ${isOpen ? "open" : "closed"}${isMobile ? " preview-mobile-portal" : ""}`}
      ref={previewRef}
      style={isMobile ? undefined : { width: isOpen ? `${previewWidth}%` : "60px" }}
    >
      <div className="preview-header">
        <button
          type="button"
          className="preview-mobile-back"
          onClick={() => (onMobileBack ? onMobileBack() : handleToggle())}
          aria-label="Back to chat"
          title="Back to chat"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <span className="preview-mobile-filename" title={filename || file?.name || "Document"}>
          {filename || file?.name || "Document"}
        </span>
        <button
          type="button"
          className="preview-mobile-download"
          onClick={handleMobileDownload}
          disabled={mobileDownloading || (!file && !documentId)}
          aria-label="Download document"
          title="Download document"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </button>
        <h2>Preview</h2>
        <button
          className="preview-toggle"
          title={isOpen ? "Collapse preview (Ctrl+P)" : "Expand preview (Ctrl+P)"}
          aria-label="Toggle preview panel"
          aria-expanded={isOpen}
          onClick={handleToggle}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
      </div>

      {isOpen && (
        <div className="preview-content">
          {file ? (
            <PreviewRenderer
              file={file}
              fileUrl={fileUrl}
              documentId={documentId}
              filename={filename || file?.name}
              onTextSaved={onTextSaved}
            />
          ) : (
            <EmptyPreview />
          )}
        </div>
      )}

      {/* Floating summarize toolbar (no selection rectangle to avoid UI clutter) */}
      {selUI.visible && selUI.rect && (
        <>
          <div
            className={`selection-toolbar ${justShown ? 'enter' : ''} ${fadingOut ? 'leave' : ''}`}
            style={{
              position: 'fixed',
              zIndex: 1001,
              left: toolbarPos.left,
              top: toolbarPos.top
            }}
            ref={toolbarRef}
          >
            <button
              className="summarize-mini"
              onClick={() => {
                onSummarizeSelection && onSummarizeSelection(selUI.text);
                setFadingOut(true);
                setTimeout(() => setSelUI({ visible: false, text: "", rect: null }), 160);
                try {
                  const s = window.getSelection && window.getSelection();
                  if (s && s.removeAllRanges) s.removeAllRanges();
                } catch (_) { /* ignore */ }
              }}
              title="Summarize selection and send to chat"
            >
              Summarize
            </button>
            <button
              className="close-mini"
              onClick={() => {
                setFadingOut(true);
                setTimeout(() => setSelUI({ visible: false, text: "", rect: null }), 160);
              }}
              title="Close"
            >
              ×
            </button>
          </div>
        </>
      )}
    </div>
  );

  if (isMobile) {
    if (!isOpen) return null;
    return createPortal(panelNode, document.body);
  }

  return panelNode;
};

// --- Inner Components ---
function PreviewRenderer({ file, fileUrl, documentId, filename, onTextSaved }) {
  if (!file) return null;

  const type = file.type;
  const extension = file.name?.split(".").pop().toLowerCase();

  // Loading state for document preview
  if (type === "loading") {
    return (
      <div className="preview-loading">
        <div className="loading-spinner"></div>
        <p>Loading document preview...</p>
        <p className="loading-subtitle">Please wait while we prepare your document</p>
      </div>
    );
  }

  // PDF preview
  if (type === "application/pdf" || extension === "pdf") {
    return (
      <div className="pdf-preview">
        <div className="pdf-frame-wrapper">
          <object data={fileUrl} type="application/pdf" className="pdf-frame">
            <div className="preview-fallback">
              <p>PDF preview not supported.</p>
              <a href={fileUrl} target="_blank" rel="noreferrer" className="fallback-link">
                Open in new tab
              </a>
            </div>
          </object>
        </div>
      </div>
    );
  }

  // Text preview
  if (type === "text/plain" || extension === "txt") {
    return <PlainTextPreview file={file} documentId={documentId} filename={filename} onTextSaved={onTextSaved} />;
  }

  // Spreadsheet preview
  if (
    type === "text/csv" ||
    type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    extension === "csv" ||
    extension === "xlsx"
  ) {
    return <SpreadsheetPreview documentId={documentId} fileType={extension} />;
  }

  // Word (.docx) client-side preview
  if (
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    extension === "docx"
  ) {
    return (
      <DocxPreview
        file={file}
        fileUrl={fileUrl}
        documentId={documentId}
        filename={filename}
      />
    );
  }

  // Legacy Word (.doc) fallback
  if (type === "application/msword" || extension === "doc") {
    return (
      <DocUnsupportedFallback
        file={file}
        fileUrl={fileUrl}
        documentId={documentId}
        filename={filename}
      />
    );
  }

  return (
    <div className="preview-fallback">
      <p>Preview not available</p>
      <p className="fallback-subtitle">For this file type</p>
    </div>
  );
}

function PlainTextPreview({ file, documentId, filename, onTextSaved }) {
  const [text, setText] = useState("Loading...");
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState("");
  const [status, setStatus] = useState("saved");
  const [isSaving, setIsSaving] = useState(false);
  const textareaRef = useRef(null);
  const { showToast } = useToast();

  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = reader.result?.toString() ?? "";
      setText(content);
      setEditedText(content);
      setStatus("saved");
    };
    reader.onerror = (err) => {
      console.error("File read error:", err);
      setText("Failed to load text preview.");
      setEditedText("Failed to load text preview.");
    };
    reader.readAsText(file);
  }, [file]);

  // Auto-resize textarea while editing
  useEffect(() => {
    if (textareaRef.current && isEditing) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [editedText, isEditing]);

  const handleEdit = () => {
    setIsEditing(true);
    setStatus("unsaved");
    setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(
        textareaRef.current.value.length,
        textareaRef.current.value.length
      );
    }, 10);
  };

  const handleTextChange = (e) => {
    setEditedText(e.target.value);
    if (status !== "unsaved") setStatus("unsaved");
  };

  const handleCancel = () => {
    // Revert edits and exit edit mode
    setEditedText(text);
    setIsEditing(false);
    setStatus("saved");
    showToast && showToast("Edit cancelled", { type: "info" });
  };

  const doSave = async () => {
    if (!documentId) {
      setText(editedText);
      setIsEditing(false);
      setStatus("saved");
      showToast && showToast("Successfully edited (saved locally)", { type: "success" });
      return;
    }
    try {
      setIsSaving(true);
      const res = await apiFetch(`/api/document/${documentId}/text`, {
        method: "PATCH",
        body: JSON.stringify({ text: editedText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.message || data?.error || "Save failed";
        throw new Error(msg);
      }
      // Removed sensitive content informational toast per user request
      setText(editedText);
      setIsEditing(false);
      setStatus("saved");
      onTextSaved && onTextSaved(data?.message || "Saved");
      showToast && showToast("Successfully edited", { type: "success" });
    } catch (e) {
      showToast && showToast(e.message || "Save failed", { type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  // Ctrl+S to save (do not include doSave in deps to keep stable; allowed via lint directive)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (isEditing && (e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        doSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);

  return (
    <div className="text-preview text-preview-wrapper">
      <div className="text-actions">
        <button
          className={`btn-edit-save ${isEditing ? 'save-mode' : ''}`}
          onClick={isEditing ? doSave : handleEdit}
          disabled={isSaving}
          title={isEditing ? 'Save (Ctrl+S)' : 'Edit document text'}
          aria-label={isEditing ? 'Save document text' : 'Edit document text'}
        >
          {isEditing ? (isSaving ? 'Saving…' : 'Save') : 'Edit'}
        </button>
        {isEditing && (
          <button
            className="btn-cancel-edit"
            onClick={handleCancel}
            disabled={isSaving}
            title="Cancel editing"
            aria-label="Cancel editing"
          >
            Cancel
          </button>
        )}
        <div className={`text-status ${status}`}>
          {status === 'saved' ? '✓ Saved' : '• Unsaved changes'}
        </div>
      </div>

      {isEditing ? (
        <textarea
          ref={textareaRef}
          className="txt-preview txt-editor"
          value={editedText}
          onChange={handleTextChange}
          spellCheck="false"
          rows={1}
        />
      ) : (
        <pre className="txt-preview">{text}</pre>
      )}
    </div>
  );
}

const DOCX_LOAD_TIMEOUT_MS = 30000;
const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i;

function isSafeLinkHref(rawValue) {
  if (!rawValue) return false;
  const trimmed = String(rawValue).replace(/[\u0000-\u0020]+/g, "");
  if (!trimmed) return false;
  if (trimmed.startsWith("#")) return true;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return SAFE_LINK_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function isSafeMediaSrc(rawValue) {
  if (!rawValue) return false;
  const trimmed = String(rawValue).trim();
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === "blob:" || parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeDocxContainer(container) {
  if (!container) return;

  const blockedTags = container.querySelectorAll(
    "script, iframe, object, embed, form, base, meta, link"
  );
  blockedTags.forEach((node) => node.remove());

  const allElements = container.querySelectorAll("*");
  allElements.forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc") {
        el.removeAttribute(attr.name);
        return;
      }

      if (name === "href" || name === "xlink:href" || name === "formaction") {
        if (!isSafeLinkHref(attr.value)) {
          el.removeAttribute(attr.name);
        } else if (el.tagName === "A" && !String(attr.value).trim().startsWith("#")) {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
        return;
      }

      if (name === "src" || name === "poster" || name === "action") {
        if (!isSafeMediaSrc(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
    });
  });
}

async function triggerFileDownload(documentId, file, fileUrl, filename, showToast) {
  const downloadName = filename || file?.name || "document";
  try {
    if (documentId) {
      const res = await downloadDocument(documentId);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    if (fileUrl) {
      const a = document.createElement("a");
      a.href = fileUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    throw new Error("Download unavailable for this file");
  } catch (err) {
    showToast?.(err?.message || "Failed to download document", { type: "error" });
  }
}

function DocUnsupportedFallback({ file, fileUrl, documentId, filename }) {
  const { showToast } = useToast();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await triggerFileDownload(documentId, file, fileUrl, filename, showToast);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="preview-fallback">
      <p>Preview isn&apos;t available for .doc files</p>
      <p className="fallback-subtitle">Download the document to view it locally.</p>
      <button
        type="button"
        className="fallback-link fallback-button"
        onClick={handleDownload}
        disabled={downloading}
      >
        {downloading ? "Downloading..." : "Download File"}
      </button>
    </div>
  );
}

function hideEmptyDocxSections(container) {
  if (!container) return;
  const sections = container.querySelectorAll(".docx-wrapper > section.docx");
  sections.forEach((section) => {
    const bodyChildren = Array.from(section.children).filter((child) => {
      const tag = child.tagName;
      return tag !== "HEADER" && tag !== "FOOTER" && tag !== "STYLE";
    });

    const hasRealContent = bodyChildren.some((el) => {
      const text = (el.textContent || "").replace(/\u00a0/g, " ").trim();
      if (text.length > 0) return true;
      const mediaSelector =
        "img, table, svg, canvas, math, object, picture, video, [class*='drawing'], [class*='omml'], [class*='math']";
      return el.matches(mediaSelector) || Boolean(el.querySelector(mediaSelector));
    });

    if (!hasRealContent) {
      section.style.display = "none";
    }
  });
}

function scaleOversizedDocxTables(container) {
  if (!container) return;
  const sections = container.querySelectorAll(".docx-wrapper > section.docx");
  sections.forEach((section) => {
    const style = window.getComputedStyle(section);
    const padLeft = parseFloat(style.paddingLeft) || 0;
    const padRight = parseFloat(style.paddingRight) || 0;
    const contentWidth = Math.max(120, section.clientWidth - padLeft - padRight);

    const tables = section.querySelectorAll("table");
    tables.forEach((table) => {
      if (table.parentElement?.closest("table")) return;
      const tableWidth = table.scrollWidth || table.offsetWidth;
      if (tableWidth > contentWidth + 1) {
        const ratio = contentWidth / tableWidth;
        table.style.transformOrigin = "top left";
        table.style.transform = `scale(${ratio})`;
        table.style.marginBottom = `${Math.round(table.offsetHeight * (ratio - 1))}px`;
      }
    });
  });
}

function DocxPreview({ file, fileUrl, documentId, filename }) {
  const { showToast } = useToast();
  const scrollRef = useRef(null);
  const stageRef = useRef(null);
  const pinchRef = useRef(null);
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });
  const [status, setStatus] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [fitScale, setFitScale] = useState(1);
  const [customScale, setCustomScale] = useState(null); // null => Fit to width

  const activeScale = customScale ?? fitScale;
  const isZoomedBeyondFit = customScale !== null && customScale > fitScale + 0.005;

  const measureAndFit = () => {
    const scrollEl = scrollRef.current;
    const stageEl = stageRef.current;
    if (!scrollEl || !stageEl) return;

    const wrapper = stageEl.querySelector(".docx-wrapper");
    const target = wrapper || stageEl;
    const w = target.scrollWidth || stageEl.scrollWidth;
    const h = target.scrollHeight || stageEl.scrollHeight;
    if (!w || !h) return;

    setNaturalSize((prev) =>
      prev.width === w && prev.height === h ? prev : { width: w, height: h }
    );

    const isNarrow = typeof window !== "undefined" && window.innerWidth <= 768;
    const horizontalMargin = isNarrow ? 16 : 44;
    const availableWidth = Math.max(160, scrollEl.clientWidth - horizontalMargin);
    const nextFit = Math.min(1, Math.floor((availableWidth / w) * 1000) / 1000);
    setFitScale(nextFit);
  };

  useEffect(() => {
    if (status !== "ready") return;
    measureAndFit();
    const rafId = requestAnimationFrame(() => measureAndFit());

    const handleOrientation = () => {
      measureAndFit();
      setTimeout(measureAndFit, 150);
    };
    window.addEventListener("orientationchange", handleOrientation);
    window.addEventListener("resize", handleOrientation);

    const scrollEl = scrollRef.current;
    if (!scrollEl || typeof ResizeObserver === "undefined") {
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener("orientationchange", handleOrientation);
        window.removeEventListener("resize", handleOrientation);
      };
    }

    const ro = new ResizeObserver(() => {
      measureAndFit();
    });
    ro.observe(scrollEl);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("orientationchange", handleOrientation);
      window.removeEventListener("resize", handleOrientation);
      ro.disconnect();
    };
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    let timedOut = false;
    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, DOCX_LOAD_TIMEOUT_MS);

    const loadDocx = async () => {
      setStatus("loading");
      setErrorMessage("");
      setCustomScale(null);
      setNaturalSize({ width: 0, height: 0 });

      try {
        let arrayBuffer;
        if (documentId) {
          const res = await apiFetch(`/api/document/${documentId}/download`, {
            signal: controller.signal,
          });
          if (!res.ok) {
            const errPayload = await res.json().catch(() => ({}));
            throw new Error(
              errPayload.message || errPayload.error || "Failed to load Word document"
            );
          }
          arrayBuffer = await res.arrayBuffer();
        } else if (file instanceof File) {
          arrayBuffer = await file.arrayBuffer();
        } else {
          throw new Error("Document source unavailable");
        }

        if (cancelled || timedOut) return;

        const container = stageRef.current;
        if (!container) {
          throw new Error("Preview container unavailable");
        }

        container.innerHTML = "";
        await renderAsync(arrayBuffer, container, null, {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: true,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: false,
          useBase64URL: true,
        });

        if (cancelled || timedOut) return;
        sanitizeDocxContainer(container);
        hideEmptyDocxSections(container);
        scaleOversizedDocxTables(container);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        if (stageRef.current) {
          stageRef.current.innerHTML = "";
        }
        setStatus("error");
        if (timedOut) {
          setErrorMessage("Preview timed out after 30 seconds.");
        } else if (err?.name === "AbortError") {
          setErrorMessage("Preview request was cancelled.");
        } else {
          setErrorMessage(err?.message || "Failed to render Word document.");
        }
      } finally {
        clearTimeout(timeoutId);
      }
    };

    loadDocx();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [documentId, file]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await triggerFileDownload(documentId, file, fileUrl, filename, showToast);
    } finally {
      setDownloading(false);
    }
  };

  const handleZoomOut = () => {
    setCustomScale((prev) => {
      const current = prev ?? fitScale;
      return Math.max(0.25, Number((current - 0.15).toFixed(2)));
    });
  };

  const handleZoomIn = () => {
    setCustomScale((prev) => {
      const current = prev ?? fitScale;
      return Math.min(2.5, Number((current + 0.15).toFixed(2)));
    });
  };

  const handleZoomFit = () => {
    setCustomScale(null);
  };

  const handleDocTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = {
        startDist: Math.hypot(dx, dy) || 1,
        startScale: activeScale,
      };
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      const touch = e.touches[0];
      const prev = lastTapRef.current;
      const dt = now - prev.time;
      const dist = Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y);
      if (dt > 0 && dt < 300 && dist < 30) {
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        setCustomScale((cur) => {
          if (cur !== null && cur > fitScale + 0.005) return null;
          return Math.min(2.5, Number((fitScale * 1.6).toFixed(2)));
        });
      } else {
        lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
      }
    }
  };

  const handleDocTouchMove = (e) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = pinchRef.current.startScale * (dist / pinchRef.current.startDist);
      const clamped = Math.min(2.5, Math.max(0.25, Number(next.toFixed(2))));
      setCustomScale(clamped);
    }
  };

  const handleDocTouchEnd = (e) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const zoomPercent = Math.round(activeScale * 100);
  const scaledWidth = naturalSize.width ? Math.floor(naturalSize.width * activeScale) : undefined;
  const scaledHeight = naturalSize.height ? Math.ceil(naturalSize.height * activeScale) : undefined;

  return (
    <div className="docx-preview-root">
      {status === "ready" && (
        <div className="docx-toolbar">
          <div className="docx-toolbar-left" />

          <div className="docx-toolbar-center">
            <button
              type="button"
              className="docx-tool-btn"
              onClick={handleZoomOut}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <button
              type="button"
              className="docx-tool-btn"
              onClick={handleZoomIn}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>

          <div className="docx-toolbar-right">
            <button
              type="button"
              className="docx-tool-btn docx-zoom-pct-btn"
              onClick={handleZoomFit}
              title="Fit to width"
              aria-label={`Zoom ${zoomPercent} percent, click to fit width`}
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              className="docx-tool-btn"
              onClick={handleDownload}
              disabled={downloading}
              title="Download document"
              aria-label="Download document"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {status === "loading" && (
        <div className="preview-loading">
          <div className="loading-spinner"></div>
          <p>Loading Word document...</p>
          <p className="loading-subtitle">Preparing preview</p>
        </div>
      )}

      {status === "error" && (
        <div className="preview-fallback">
          <p>Unable to preview document</p>
          <p className="fallback-subtitle">{errorMessage}</p>
          <button
            type="button"
            className="fallback-link fallback-button"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading ? "Downloading..." : "Download File"}
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        className={`docx-preview-scroll${isZoomedBeyondFit ? " docx-zoomed" : ""}${
          status === "ready" ? "" : " docx-preview-hidden"
        }`}
        onTouchStart={handleDocTouchStart}
        onTouchMove={handleDocTouchMove}
        onTouchEnd={handleDocTouchEnd}
      >
        <div
          className="docx-zoom-sizer"
          style={
            scaledWidth && scaledHeight
              ? { width: `${scaledWidth}px`, height: `${scaledHeight}px` }
              : undefined
          }
        >
          <div
            ref={stageRef}
            className="docx-zoom-stage"
            style={{
              transform: `scale(${activeScale})`,
              transformOrigin: "top left",
              width: naturalSize.width ? `${naturalSize.width}px` : undefined,
            }}
          />
        </div>
      </div>

      {status === "ready" && (
        <div className="docx-floating-zoom" role="toolbar" aria-label="Document zoom controls">
          <button
            type="button"
            className="docx-tool-btn"
            onClick={handleZoomOut}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <button
            type="button"
            className="docx-tool-btn docx-zoom-pct-btn"
            onClick={handleZoomFit}
            title="Fit to width"
            aria-label={`Zoom ${zoomPercent} percent, tap to fit width`}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="docx-tool-btn"
            onClick={handleZoomIn}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

function EmptyPreview() {
  return (
    <div className="preview-empty-state">
      <div className="empty-icon">📄</div>
      <p className="empty-text">No document selected</p>
      <p className="empty-subtitle">Select a document to preview</p>
    </div>
  );
}

export default Preview;