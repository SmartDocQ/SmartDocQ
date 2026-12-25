import { apiFetch } from "../config";

async function handleJsonResponse(res, fallbackMessage = "Request failed") {
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message || data.error || fallbackMessage);
  }

  return data;
}

function requireId(documentId, action = "document action") {
  if (!documentId) {
    throw new Error(`Missing document ID for ${action}`);
  }
}

async function authFetch(url, options = {}) {
  return apiFetch(url, options);
}

export async function fetchDocuments() {
  const res = await authFetch("/api/document/my");

  return handleJsonResponse(res, "Failed to fetch upload history");
}

export async function uploadSingleDocument(file) {
  if (!file) throw new Error("No file provided for upload");

  const formData = new FormData();
  formData.append("file", file);

  const res = await authFetch("/api/document/upload", {
    method: "POST",
    body: formData,
  });

  // Keep raw Response so callers can inspect status (e.g. 409 duplicates)
  return res;
}

export async function uploadBatchDocuments(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("No files provided for batch upload");
  }

  if (files.length > 10) {
    throw new Error("Maximum 10 files allowed per batch upload");
  }

  const formData = new FormData();
  files.slice(0, 10).forEach((file) => formData.append("files", file));

  const res = await authFetch("/api/document/upload/batch", {
    method: "POST",
    body: formData,
  });

  // Keep raw Response so callers can inspect status (e.g. 409 duplicates)
  return res;
}

export async function deleteDocument(documentId) {
  requireId(documentId, "delete");

  const res = await authFetch(`/api/document/${documentId}`, {
    method: "DELETE",
  });

  return handleJsonResponse(res, "Delete failed");
}

export async function renameDocument(documentId, newName) {
  requireId(documentId, "rename");

  if (!newName || !String(newName).trim()) {
    throw new Error("New document name is required");
  }

  const trimmedName = String(newName).trim();

  const res = await authFetch(`/api/document/${documentId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: trimmedName }),
  });

  return handleJsonResponse(res, "Rename failed");
}

export async function pinDocument(documentId) {
  requireId(documentId, "pin");

  const res = await authFetch(`/api/document/${documentId}/pin`, {
    method: "POST",
  });

  return handleJsonResponse(res, "Pin failed");
}

export async function unpinDocument(documentId) {
  requireId(documentId, "unpin");

  const res = await authFetch(`/api/document/${documentId}/unpin`, {
    method: "POST",
  });

  return handleJsonResponse(res, "Unpin failed");
}

export async function downloadDocument(documentId) {
  requireId(documentId, "download");

  const res = await authFetch(`/api/document/${documentId}/download`);

  if (!res.ok) {
    let errorMessage = "Failed to download document";
    try {
      const data = await res.json();
      errorMessage = data.message || data.error || errorMessage;
    } catch {
      // ignore JSON parse failure and keep fallback message
    }
    throw new Error(errorMessage);
  }

  return res;
}

export async function getDocumentStatus(documentId) {
  requireId(documentId, "status");
  const res = await authFetch(`/api/document/${documentId}/status`);
  return handleJsonResponse(res, "Failed to check document status");
}

export async function submitDocumentConsent(documentId, consent) {
  requireId(documentId, "consent");
  const res = await authFetch(`/api/document/${documentId}/consent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ consent: Boolean(consent) }),
  });
  return handleJsonResponse(res, "Failed to submit consent");
}

export async function retryDocumentIndexing(documentId) {
  requireId(documentId, "retry");
  const res = await authFetch(`/api/document/${documentId}/retry`, {
    method: "POST",
  });
  return handleJsonResponse(res, "Failed to restart indexing");
}