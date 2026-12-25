
export function mapDocumentFromApi(doc = {}) {
  if (!doc.name && process.env.NODE_ENV !== "production") {
    console.warn("Missing document name for:", doc.doc_id || doc._id, doc);
  }

  const uploadedAt = doc.uploadedAt || doc.createdAt;
  if (!uploadedAt && process.env.NODE_ENV !== "production") {
    console.warn("Missing uploadedAt/createdAt timestamp for:", doc.doc_id || doc._id, doc);
  }

  return {
    id: doc.doc_id || doc._id || null,
    name: doc.name || "Untitled Document",
    type: doc.type || "application/octet-stream",
    size: Number(doc.size) || 0,
    uploadedAt: uploadedAt || new Date().toISOString(),
    documentId: doc._id || doc.documentId || null,
    originalName: doc.originalName || null,
    originalType: doc.originalType || null,
    pinned: !!doc.pinned,
    pinnedAt: doc.pinnedAt || null,
    processingStatus: doc.processingStatus || "done",
    processingError: doc.processingError || "",
    sensitiveFound: !!doc.sensitiveFound,
    sensitiveSummary: doc.sensitiveSummary || null,
  };
}