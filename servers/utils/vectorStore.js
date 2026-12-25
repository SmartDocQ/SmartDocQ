const fetch = require("node-fetch");
const logger = require("../lib/logger");
const { FLASK_BASE, FLASK_FETCH_TIMEOUT } = require("./flaskConfig");

async function deleteDocumentVectors(docId) {
  const normalizedId = typeof docId === "string" ? docId.trim() : "";
  if (!normalizedId) {
    throw new Error("Missing doc_id for vector deletion");
  }
  if (!process.env.SERVICE_TOKEN) {
    throw new Error("SERVICE_TOKEN is not configured");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FLASK_FETCH_TIMEOUT);

  try {
    const response = await fetch(
      `${FLASK_BASE}/api/document/${encodeURIComponent(normalizedId)}`,
      {
        method: "DELETE",
        headers: {
          "x-service-token": process.env.SERVICE_TOKEN,
        },
        signal: controller.signal,
      }
    );

    const body = await response.text();

    if (!response.ok) {
      throw new Error(
        `Flask vector deletion failed (${response.status}): ${body}`
      );
    }

    logger.info(
      { doc_id: docId },
      "Document vectors deleted successfully"
    );

    return true;
  } catch (err) {
    logger.error(
      { err, doc_id: docId },
      "Failed to delete document vectors"
    );

    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function deleteDocumentsVectors(documents) {
  if (!Array.isArray(documents) || documents.length === 0) {
    return;
  }
  for (const doc of documents) {
    if (doc && doc.doc_id) {
      await deleteDocumentVectors(doc.doc_id);
    }
  }
}

module.exports = {
  deleteDocumentVectors,
  deleteDocumentsVectors,
};
