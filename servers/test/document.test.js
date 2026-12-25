const test = require('node:test');
const assert = require('node:assert');
const express = require('express');

// Set required environment variables for routes to initialize without errors
process.env.SERVICE_TOKEN = 'test-token';
process.env.JWT_SECRET = 'test-jwt';
process.env.SESSION_SECRET = 'test-session';

// Mock middlewares before loading the router
require('../middlewares/auth');
require('../middlewares/csrf');

require.cache[require.resolve('../middlewares/auth')] = {
  exports: {
    verifyToken: (req, res, next) => {
      req.userId = 'user123';
      next();
    },
    ensureActive: (req, res, next) => next()
  }
};

require.cache[require.resolve('../middlewares/csrf')] = {
  exports: {
    verifyCsrf: (req, res, next) => next()
  }
};
const originalNodeFetch = require("node-fetch");
let mockNodeFetchHandler = null;

require.cache[require.resolve('node-fetch')] = {
  exports: function (url, options) {
    if (mockNodeFetchHandler) {
      return mockNodeFetchHandler(url, options);
    }
    return originalNodeFetch(url, options);
  }
};

const Document = require('../models/Document');
const DocChunk = require('../models/DocChunk');
const documentRouter = require('../routes/document');

test('POST /:id/index-state/building route tests', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api/document', documentRouter);

  const originalFindOneAndUpdate = Document.findOneAndUpdate;
  const originalFindById = Document.findById;
  const originalCountDocuments = DocChunk.countDocuments;

  t.afterEach(() => {
    Document.findOneAndUpdate = originalFindOneAndUpdate;
    Document.findById = originalFindById;
    DocChunk.countDocuments = originalCountDocuments;
  });

  await t.test('Legacy document with undefined indexState - should succeed and set build state', async () => {
    let capturedQuery, capturedUpdate, capturedOptions;

    Document.findOneAndUpdate = async (query, update, options) => {
      capturedQuery = query;
      capturedUpdate = update;
      capturedOptions = options;

      return {
        _id: query._id,
        indexState: {
          activeVersion: null,
          previousVersion: null,
          activeMetadata: {
            fileHash: null,
            pipelineVersion: null,
            chunkingVersion: null,
            embeddingModel: null
          },
          build: {
            version: update.$set['indexState.build'].version,
            status: 'building',
            fileHash: null,
            pipelineVersion: null,
            chunkingVersion: null,
            embeddingModel: null,
            reason: null
          }
        }
      };
    };

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc_legacy/index-state/building`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': 'test-token'
        },
        body: JSON.stringify({
          indexVersion: 'requested-uuid-123'
        })
      });
      assert.strictEqual(response.status, 200);
      const data = await response.json();
      assert.strictEqual(data.indexState.build.status, 'building');
      assert.strictEqual(data.indexState.build.version, 'requested-uuid-123');

      assert.strictEqual(capturedQuery._id, 'doc_legacy');
      assert.deepStrictEqual(capturedUpdate.$set['indexState.build'], {
        version: 'requested-uuid-123',
        status: 'building',
        fileHash: null,
        pipelineVersion: null,
        chunkingVersion: null,
        embeddingModel: null,
        reason: null
      });
    } finally {
      server.close();
    }
  });

  await t.test('Document with existing activeVersion - should preserve existing active state and update build state', async () => {
    let capturedQuery, capturedUpdate;

    Document.findOneAndUpdate = async (query, update, options) => {
      capturedQuery = query;
      capturedUpdate = update;

      return {
        _id: query._id,
        indexState: {
          activeVersion: 'active-v99',
          previousVersion: null,
          activeMetadata: {
            fileHash: 'hash-99',
            pipelineVersion: '6',
            chunkingVersion: '3',
            embeddingModel: 'gemini'
          },
          build: {
            version: 'new-build-uuid',
            status: 'building',
            fileHash: null,
            pipelineVersion: null,
            chunkingVersion: null,
            embeddingModel: null,
            reason: null
          }
        }
      };
    };

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc_active/index-state/building`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': 'test-token'
        },
        body: JSON.stringify({
          indexVersion: 'new-build-uuid'
        })
      });
      assert.strictEqual(response.status, 200);
      const data = await response.json();
      assert.strictEqual(data.indexState.activeVersion, 'active-v99');
      assert.strictEqual(data.indexState.build.status, 'building');
      assert.strictEqual(data.indexState.build.version, 'new-build-uuid');

      assert.strictEqual(capturedQuery._id, 'doc_active');
      assert.deepStrictEqual(capturedUpdate.$set['indexState.build'], {
        version: 'new-build-uuid',
        status: 'building',
        fileHash: null,
        pipelineVersion: null,
        chunkingVersion: null,
        embeddingModel: null,
        reason: null
      });
    } finally {
      server.close();
    }
  });

  await t.test('Another index build in progress - should return 409 Conflict', async () => {
    Document.findOneAndUpdate = async () => null; // Simulate CAS condition failure
    Document.findById = async (id) => ({ _id: id }); // Document exists

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc_conflict/index-state/building`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': 'test-token'
        },
        body: JSON.stringify({
          indexVersion: 'new-build-uuid'
        })
      });
      assert.strictEqual(response.status, 409);
      const data = await response.json();
      assert.strictEqual(data.message, 'Another index build is already in progress');
    } finally {
      server.close();
    }
  });

  await t.test('GET /:id/chunks/count - should succeed and return count', async () => {
    let capturedQuery;
    DocChunk.countDocuments = async (query) => {
      capturedQuery = query;
      return 42;
    };

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc_count/chunks/count?indexVersion=v_test`, {
        method: 'GET',
        headers: {
          'x-service-token': 'test-token'
        }
      });
      assert.strictEqual(response.status, 200);
      const data = await response.json();
      assert.strictEqual(data.count, 42);
      assert.deepStrictEqual(capturedQuery, { doc: 'doc_count', indexVersion: 'v_test' });
    } finally {
      server.close();
    }
  });

  await t.test('DELETE /:id - should succeed and delete document, chat, and chunks', async () => {
    let docFound = false;
    let docDeleted = false;
    let chatDeleted = false;
    let chunksDeleted = false;
    let tablesDeleted = false;

    const originalDocFindOne = Document.findOne;
    const originalDocDeleteOne = Document.deleteOne;

    Document.findOne = async (query) => {
      assert.deepStrictEqual(query, { _id: 'doc123', user: 'user123' });
      docFound = true;
      return { _id: 'doc123', user: 'user123', doc_id: 'doc_uuid_123' };
    };

    Document.deleteOne = async (query) => {
      assert.deepStrictEqual(query, { _id: 'doc123', user: 'user123' });
      docDeleted = true;
      return { deletedCount: 1 };
    };

    mockNodeFetchHandler = async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ deleted: true }),
      json: async () => ({ deleted: true }),
    });

    const Chat = require('../models/Chat');
    const originalChatFindOneAndDelete = Chat.findOneAndDelete;
    Chat.findOneAndDelete = async (query) => {
      assert.deepStrictEqual(query, { user: 'user123', document: 'doc123' });
      chatDeleted = true;
      return { _id: 'chat123', messages: [] };
    };

    const DocChunk = require('../models/DocChunk');
    const originalDocChunkDeleteMany = DocChunk.deleteMany;
    DocChunk.deleteMany = async (query) => {
      assert.deepStrictEqual(query, { doc: 'doc123' });
      chunksDeleted = true;
      return { deletedCount: 5 };
    };

    const DocumentTable = require('../models/DocumentTable');
    const originalDocumentTableDeleteMany = DocumentTable.deleteMany;
    DocumentTable.deleteMany = async (query) => {
      assert.deepStrictEqual(query, { doc_id: 'doc_uuid_123' });
      tablesDeleted = true;
      return { deletedCount: 1 };
    };

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc123`, {
        method: 'DELETE'
      });
      assert.strictEqual(response.status, 200);
      const data = await response.json();
      assert.strictEqual(data.message, 'Document deleted');
      assert.ok(docFound);
      assert.ok(docDeleted);
      assert.ok(chatDeleted);
      assert.ok(chunksDeleted);
      assert.ok(tablesDeleted);
    } finally {
      Document.findOne = originalDocFindOne;
      Document.deleteOne = originalDocDeleteOne;
      mockNodeFetchHandler = null;
      Chat.findOneAndDelete = originalChatFindOneAndDelete;
      DocChunk.deleteMany = originalDocChunkDeleteMany;
      DocumentTable.deleteMany = originalDocumentTableDeleteMany;
      server.close();
    }
  });

  await t.test('PATCH /:id/table optimistic lock conflict', async () => {
    const DocumentTable = require('../models/DocumentTable');
    
    const originalDocFindOne = Document.findOne;
    const originalTableFindOne = DocumentTable.findOne;
    
    Document.findOne = async () => ({
      _id: 'doc123',
      user: 'user123',
      doc_id: 'doc_uuid_123',
      contentHash: 'old_hash',
      data: Buffer.from('old_bytes'),
      indexState: { activeVersion: 'v1' }
    });

    DocumentTable.findOne = async () => ({
      _id: 'table123',
      doc_id: 'doc_uuid_123',
      headers: ['A', 'B'],
      rows: [['1', '2']],
      __v: 2
    });

    const server = app.listen(0);
    const { port } = server.address();

    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc123/table`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sheet: 'Sheet1',
          __v: 1, // Mismatched version
          mutations: [{ type: 'update', row: 0, column: 1, value: '3' }]
        })
      });

      assert.strictEqual(response.status, 409);
      const data = await response.json();
      assert.ok(data.message.includes('Conflict'));
    } finally {
      Document.findOne = originalDocFindOne;
      DocumentTable.findOne = originalTableFindOne;
      server.close();
    }
  });

  await t.test('PATCH /:id/table successful update', async () => {
    const DocumentTable = require('../models/DocumentTable');
    const EditHistory = require('../models/EditHistory');
    const DocChunk = require('../models/DocChunk');

    const originalDocFindOne = Document.findOne;
    const originalTableFindOne = DocumentTable.findOne;
    const originalEditInsert = EditHistory.insertMany;
    const originalChunkBulk = DocChunk.bulkWrite;
    const originalGlobalFetch = global.fetch;

    let tableSaved = false;
    let docSaved = false;
    let historySaved = false;
    let chunksUpdated = false;

    const mockDoc = {
      _id: 'doc123',
      user: 'user123',
      doc_id: 'doc_uuid_123',
      contentHash: 'old_hash',
      data: Buffer.from('old_bytes'),
      indexState: { activeVersion: 'v1' },
      save: async () => { docSaved = true; }
    };

    Document.findOne = async () => mockDoc;

    const mockTable = {
      _id: 'table123',
      doc_id: 'doc_uuid_123',
      headers: ['A', 'B'],
      rows: [['1', '2']],
      __v: 1,
      markModified: () => {},
      save: async () => { tableSaved = true; }
    };

    DocumentTable.findOne = async () => mockTable;
    EditHistory.insertMany = async () => { historySaved = true; };
    DocChunk.bulkWrite = async () => { chunksUpdated = true; };

    // Set the node-fetch mock handler
    mockNodeFetchHandler = async (url, options) => {
      if (url.includes('/api/internal/document/sync-table')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            file_bytes: Buffer.from('new_bytes').toString('base64'),
            updated_chunks: [{ chunk_id: 'doc_uuid_123:v1:0', chunk_index: 0, text: 'new text' }]
          })
        };
      }
      return originalNodeFetch(url, options);
    };

    const server = app.listen(0);
    const { port } = server.address();

    try {
      const response = await fetch(`http://localhost:${port}/api/document/doc123/table`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sheet: 'Sheet1',
          __v: 1,
          mutations: [{ type: 'update', row: 0, column: 1, value: '3' }]
        })
      });

      assert.strictEqual(response.status, 200);
      const data = await response.json();
      assert.strictEqual(data.success, true);
      assert.ok(tableSaved);
      assert.ok(docSaved);
      assert.ok(historySaved);
      assert.ok(chunksUpdated);
    } finally {
      Document.findOne = originalDocFindOne;
      DocumentTable.findOne = originalTableFindOne;
      EditHistory.insertMany = originalEditInsert;
      DocChunk.bulkWrite = originalChunkBulk;
      mockNodeFetchHandler = null;
      server.close();
    }
  });

  await t.test('POST /upload returns 201 immediately and background indexing sets done, awaiting-consent, and failed', async () => {
    const originalProtoSave = Document.prototype.save;
    const originalDocFindOne = Document.findOne;
    const originalDocFindById = Document.findById;
    const originalFindByIdAndUpdate = Document.findByIdAndUpdate;

    const docsById = new Map();

    Document.findOne = (query) => {
      if (query && query.contentHash) {
        return { select: async () => null };
      }
      if (query && query._id) {
        const found = docsById.get(String(query._id)) || null;
        return {
          select: async () => found,
        };
      }
      return { select: async () => null };
    };

    Document.prototype.save = async function () {
      if (!this.doc_id) this.doc_id = String(this._id);
      docsById.set(String(this._id), this);
      return this;
    };

    Document.findById = async (id) => docsById.get(String(id)) || null;
    Document.findByIdAndUpdate = async (id, update) => {
      const existing = docsById.get(String(id));
      if (existing && update?.$set) {
        Object.assign(existing, update.$set);
      }
      return existing || null;
    };

    const runUploadCase = async (port, filename, flaskHandler) => {
      mockNodeFetchHandler = flaskHandler;
      const form = new FormData();
      form.append('file', new Blob(['hello world'], { type: 'text/plain' }), filename);
      const res = await fetch(`http://localhost:${port}/api/document/upload`, {
        method: 'POST',
        body: form,
      });
      return res;
    };

    const server = app.listen(0);
    const { port } = server.address();

    try {
      // 1. Slow indexing job -> upload returns 201 before Flask finishes, then status becomes done
      let releaseSlowFlask;
      const slowFlaskGate = new Promise((resolve) => {
        releaseSlowFlask = resolve;
      });
      let slowFlaskFinished = false;

      const resDone = await runUploadCase(port, 'slow.txt', async (url) => {
        if (String(url).includes('index')) {
          await slowFlaskGate;
          slowFlaskFinished = true;
          return {
            ok: true,
            status: 200,
            json: async () => ({ message: 'Indexed', requireConfirmation: false }),
          };
        }
        return originalNodeFetch(url);
      });

      assert.strictEqual(resDone.status, 201);
      const doneUploadData = await resDone.json();
      assert.strictEqual(doneUploadData.processingStatus, 'queued');
      assert.strictEqual(slowFlaskFinished, false, 'Upload must return 201 without awaiting Flask');

      releaseSlowFlask();
      await new Promise((r) => setTimeout(r, 30));

      const statusDoneRes = await fetch(`http://localhost:${port}/api/document/${doneUploadData.documentId}/status`);
      assert.strictEqual(statusDoneRes.status, 200);
      const statusDoneData = await statusDoneRes.json();
      assert.strictEqual(statusDoneData.processingStatus, 'done');

      // 2. awaiting-consent
      const resConsent = await runUploadCase(port, 'pii.txt', async (url) => {
        if (String(url).includes('index')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              requireConfirmation: true,
              sensitiveSummary: { email: 2 },
            }),
          };
        }
        return originalNodeFetch(url);
      });
      assert.strictEqual(resConsent.status, 201);
      const consentUploadData = await resConsent.json();
      await new Promise((r) => setTimeout(r, 30));

      const statusConsentRes = await fetch(`http://localhost:${port}/api/document/${consentUploadData.documentId}/status`);
      const statusConsentData = await statusConsentRes.json();
      assert.strictEqual(statusConsentData.processingStatus, 'awaiting-consent');
      assert.strictEqual(statusConsentData.sensitiveFound, true);
      assert.deepStrictEqual(statusConsentData.sensitiveSummary, { email: 2 });

      // 3. failed
      const resFailed = await runUploadCase(port, 'broken.txt', async (url) => {
        if (String(url).includes('index')) {
          return {
            ok: false,
            status: 500,
            json: async () => ({ error: 'Parser crashed' }),
          };
        }
        return originalNodeFetch(url);
      });
      assert.strictEqual(resFailed.status, 201);
      const failedUploadData = await resFailed.json();
      await new Promise((r) => setTimeout(r, 30));

      const statusFailedRes = await fetch(`http://localhost:${port}/api/document/${failedUploadData.documentId}/status`);
      const statusFailedData = await statusFailedRes.json();
      assert.strictEqual(statusFailedData.processingStatus, 'failed');
      assert.strictEqual(statusFailedData.processingError, 'Parser crashed');
    } finally {
      Document.prototype.save = originalProtoSave;
      Document.findOne = originalDocFindOne;
      Document.findById = originalDocFindById;
      Document.findByIdAndUpdate = originalFindByIdAndUpdate;
      mockNodeFetchHandler = null;
      server.close();
    }
  });

  await t.test('POST /:id/retry is atomic (double retry) and only allows failed documents', async () => {
    const originalFindOneAndUpdate = Document.findOneAndUpdate;
    const originalDocFindOne = Document.findOne;
    const originalDocFindById = Document.findById;

    let flaskCalls = 0;
    const docRecord = {
      _id: 'doc_retry_1',
      doc_id: 'doc_retry_1',
      user: 'user123',
      processingStatus: 'failed',
      processingError: 'Previous failure',
      processingStartedAt: new Date(0),
      processingVersion: 1,
      save: async function () { return this; },
    };

    Document.findOneAndUpdate = async (query, update) => {
      if (
        String(query._id) === docRecord._id &&
        query.user === docRecord.user &&
        query.processingStatus === docRecord.processingStatus
      ) {
        Object.assign(docRecord, update.$set);
        return docRecord;
      }
      return null;
    };

    Document.findOne = () => ({
      select: async () => docRecord,
    });

    Document.findById = async (id) => (String(id) === docRecord._id ? docRecord : null);

    mockNodeFetchHandler = async (url) => {
      if (String(url).includes('index')) {
        flaskCalls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ message: 'Indexed', requireConfirmation: false }),
        };
      }
      return originalNodeFetch(url);
    };

    const server = app.listen(0);
    const { port } = server.address();

    try {
      const [r1, r2] = await Promise.all([
        fetch(`http://localhost:${port}/api/document/doc_retry_1/retry`, { method: 'POST' }),
        fetch(`http://localhost:${port}/api/document/doc_retry_1/retry`, { method: 'POST' }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      assert.deepStrictEqual(statuses, [200, 409]);

      await new Promise((r) => setTimeout(r, 30));
      assert.strictEqual(flaskCalls, 1, 'Double retry must only trigger one indexing job');
      assert.strictEqual(docRecord.processingStatus, 'done');
      assert.ok(docRecord.processingStartedAt.getTime() > 0);
    } finally {
      Document.findOneAndUpdate = originalFindOneAndUpdate;
      Document.findOne = originalDocFindOne;
      Document.findById = originalDocFindById;
      mockNodeFetchHandler = null;
      server.close();
    }
  });

  await t.test('GET /:id/_meta resolves document by doc_id as well as _id', async () => {
    const originalDocFindOne = Document.findOne;
    let capturedQuery = null;

    Document.findOne = (query) => {
      capturedQuery = query;
      return {
        select: async () => ({
          contentHash: 'abc',
          sensitiveFound: true,
          consentConfirmed: false,
          sensitiveSummary: { email: 1 },
          processingStatus: 'awaiting-consent',
        }),
      };
    };

    const server = app.listen(0);
    const { port } = server.address();
    try {
      const res = await fetch(`http://localhost:${port}/api/document/custom-doc-id-123/_meta`, {
        headers: { 'x-service-token': 'test-token' },
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.sensitiveFound, true);
      assert.strictEqual(data.consentConfirmed, false);
      assert.deepStrictEqual(capturedQuery.$or, [{ doc_id: 'custom-doc-id-123' }]);
    } finally {
      Document.findOne = originalDocFindOne;
      server.close();
    }
  });
});
