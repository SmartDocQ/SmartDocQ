const express = require("express");
const router = express.Router();
const User = require("../models/User");
const Document = require("../models/Document");
const Chat = require("../models/Chat");
const ContactReport = require("../models/ContactReport");
const { verifyToken, isAdmin } = require("../middlewares/auth");
const { verifyCsrf } = require("../middlewares/csrf");
const { deleteDocumentVectors, deleteDocumentsVectors } = require("../utils/vectorStore");
const { validate } = require("../middlewares/validate");
const { sendError } = require("../middlewares/apiResponse");
const { idParamSchema } = require("../validators/adminSchemas");
const fetch = require("node-fetch");
const mongoose = require("mongoose");
const cloudinary = require('cloudinary').v2;
const logger = require("../lib/logger");

// Dashboard overview
router.get("/dashboard", verifyToken, isAdmin, async (req, res) => {
  try {
    // Get counts
    const totalUsers = await User.countDocuments();
    const totalDocuments = await Document.countDocuments();
    const totalChats = await Chat.countDocuments();
    const totalReports = await ContactReport.countDocuments();
    
    // Get storage usage from MongoDB database stats (Atlas-backed)
    let storageUsed = 0;
    try {
      const dbStats = await mongoose.connection.db.stats();
      // Prefer storageSize; fallback to dataSize
      storageUsed = Number(dbStats?.storageSize || dbStats?.dataSize || 0);
    } catch (e) {
      logger.warn({ err: e }, "Failed to fetch db stats; storageUsed set to 0");
    }
    
    // Get conversion rate
    const totalWordDocs = await Document.countDocuments({
      $or: [
        { originalType: "application/msword" },
        { originalType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }
      ]
    });
    const convertedDocs = await Document.countDocuments({
      type: "application/pdf",
      $or: [
        { originalType: "application/msword" },
        { originalType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }
      ]
    });
    const conversionRate = totalWordDocs > 0 ? Math.round((convertedDocs / totalWordDocs) * 100) : 0;
    
    // Online users window (in minutes); default 10 minutes
    const onlineWindowMin = Math.max(1, parseInt(process.env.ONLINE_WINDOW_MINUTES || '10', 10));
    const since = new Date(Date.now() - onlineWindowMin * 60 * 1000);

    // Compute online users by union of recent lastLogin, recent chats, and recent document activity
    const [recentLoginUsers, recentChatUsers, recentDocUsers] = await Promise.all([
      // Users who logged in recently and are active
      User.distinct('_id', { lastLogin: { $gte: since }, isActive: true }).catch(() => []),
      // Users who chatted recently
      Chat.distinct('user', { updatedAt: { $gte: since } }).catch(() => []),
      // Users who uploaded recently
      Document.distinct('user', { uploadedAt: { $gte: since } }).catch(() => []),
    ]);

    const onlineSet = new Set();
    // Union all sources of recent activity
    recentLoginUsers.forEach(u => onlineSet.add(String(u)));
    recentChatUsers.forEach(u => onlineSet.add(String(u)));
    recentDocUsers.forEach(u => onlineSet.add(String(u)));
    const onlineUsers = onlineSet.size;
    
    // Get document types distribution from Atlas
    const documents = await Document.find({}, { type: 1, name: 1 });
    
    // Process document types into the format expected by frontend
    const documentTypes = {
      pdf: 0,
      word: 0,
      powerpoint: 0,
      excel: 0,
      text: 0,
      others: 0
    };
    
    documents.forEach((doc) => {
      const mimeType = doc.type;
      const fileName = doc.name || '';
      const extension = fileName.split('.').pop()?.toLowerCase();
      
      // Check by MIME type first, then fallback to file extension
      if (mimeType === "application/pdf" || extension === 'pdf') {
        documentTypes.pdf++;
      } else if (mimeType === "application/msword" || 
                 mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                 ['doc', 'docx'].includes(extension)) {
        documentTypes.word++;
      } else if (mimeType === "application/vnd.ms-powerpoint" || 
                 mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
                 ['ppt', 'pptx'].includes(extension)) {
        documentTypes.powerpoint++;
      } else if (mimeType === "application/vnd.ms-excel" || 
                 mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
                 ['xls', 'xlsx'].includes(extension)) {
        documentTypes.excel++;
      } else if (mimeType === "text/plain" || 
                 mimeType === "text/markdown" ||
                 ['txt', 'md', 'text'].includes(extension)) {
        documentTypes.text++;
      } else {
        documentTypes.others++;
      }
    });
    
    // Aggregate feedback from chats (assistant messages with ratings)
    const feedbackAgg = await Chat.aggregate([
      { $unwind: "$messages" },
      { $match: { "messages.role": "assistant", "messages.rating": { $in: ["positive", "negative"] } } },
      { $group: { _id: "$messages.rating", count: { $sum: 1 } } }
    ]);
    // Report types distribution by content (feedback, bug, feature_request, other)
    const reportTypeAgg = await ContactReport.aggregate([
      {
        $project: {
          text: {
            $concat: [
              { $ifNull: ["$subject", ""] },
              " ",
              { $ifNull: ["$message", ""] }
            ]
          }
        }
      },
      {
        $project: {
          type: {
            $switch: {
              branches: [
                { case: { $regexMatch: { input: "$text", regex: /bug|error|issue|fail|crash/i } }, then: "bug" },
                { case: { $regexMatch: { input: "$text", regex: /feature|request|enhancement|improvement/i } }, then: "feature_request" },
                { case: { $regexMatch: { input: "$text", regex: /feedback|suggestion|opinion|comment/i } }, then: "feedback" }
              ],
              default: "other"
            }
          }
        }
      },
      { $group: { _id: "$type", count: { $sum: 1 } } }
    ]);
    const reportTypes = { feedback: 0, bug: 0, feature_request: 0, other: 0 };
    reportTypeAgg.forEach(r => {
      if (r && typeof r._id === "string" && reportTypes.hasOwnProperty(r._id)) {
        reportTypes[r._id] = r.count || 0;
      }
    });

    const feedbackSummary = { positive: 0, negative: 0 };
    feedbackAgg.forEach(row => {
      if (row && (row._id === "positive" || row._id === "negative")) {
        feedbackSummary[row._id] = row.count || 0;
      }
    });

    // Get recent activities
    const recentDocuments = await Document.find()
      .select("-data")
      .populate("user", "username email")
      .sort({ uploadedAt: -1 })
      .limit(20);
    
    const recentActivities = recentDocuments.map(doc => ({
      type: doc.originalType ? "document_convert" : "document_upload",
      description: `${doc.user?.username || "Unknown"} ${doc.originalType ? "converted" : "uploaded"} "${doc.name}"`,
      timestamp: doc.uploadedAt,
      status: "success",
      userId: doc.user?._id,
      documentId: doc._id
    }));
    
    // ===== Pull runtime metrics from /metrics and compute summaries + percentiles =====
    let performance = undefined;
    try {
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const resp = await fetch(`${baseUrl}/metrics`);
      if (resp.ok) {
        const text = await resp.text();
        let totalCount = 0;
        let totalSum = 0;
        let successCount = 0;
        let uptimeSeconds = 0;
        let cpuUser = 0;
        let cpuSystem = 0;
        let memRss = 0;
        const overallBuckets = new Map(); // le(string)=>count (cumulative)
        const routeBuckets = new Map();   // route=> Map(le=>count)
        const routeCounts = new Map();    // route=> count
        const lines = text.split(/\n+/);
        for (const line of lines) {
          if (!line || line.startsWith("#")) continue;
          if (line.startsWith("http_request_duration_seconds_bucket")) {
            const labelsStr = line.slice(line.indexOf("{") + 1, line.indexOf("}"));
            const parts = labelsStr.split(",").map(s => s.trim());
            const labels = {};
            for (const p of parts) {
              const eq = p.indexOf("=");
              if (eq > 0) {
                const k = p.slice(0, eq);
                const v = p.slice(eq + 1).replace(/^\"|\"$/g, "");
                labels[k] = v;
              }
            }
            const le = labels.le;
            const route = labels.route || 'unknown';
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val) && le != null) {
              overallBuckets.set(String(le), (overallBuckets.get(String(le)) || 0) + val);
              if (!routeBuckets.has(route)) routeBuckets.set(route, new Map());
              const rb = routeBuckets.get(route);
              rb.set(String(le), (rb.get(String(le)) || 0) + val);
            }
            continue;
          }
          if (line.startsWith("http_request_duration_seconds_sum")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) totalSum += val;
          } else if (line.startsWith("http_request_duration_seconds_count")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) totalCount += val;
            const braceStart = line.indexOf('{');
            if (braceStart !== -1) {
              const labelsStr2 = line.slice(braceStart + 1, line.indexOf('}', braceStart));
              const parts2 = labelsStr2.split(',').map(s => s.trim());
              let route2 = 'unknown';
              let statusCodeStr = undefined;
              for (const p of parts2) {
                const eq = p.indexOf('=');
                if (eq > 0) {
                  const k = p.slice(0, eq);
                  const v = p.slice(eq + 1).replace(/^\"|\"$/g, "");
                  if (k === 'route') route2 = v;
                  if (k === 'status_code') statusCodeStr = v;
                }
              }
              // Count 2xx as success (200-299)
              const sc = Number(statusCodeStr);
              if (!Number.isNaN(sc) && sc >= 200 && sc < 300 && !Number.isNaN(val)) {
                successCount += val;
              }
              routeCounts.set(route2, (routeCounts.get(route2) || 0) + (Number.isNaN(val) ? 0 : val));
            }
          } else if (line.startsWith("process_uptime_seconds")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) uptimeSeconds = val;
          } else if (line.startsWith("process_cpu_user_seconds_total")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) cpuUser = val;
          } else if (line.startsWith("process_cpu_system_seconds_total")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) cpuSystem = val;
          } else if (line.startsWith("process_resident_memory_bytes")) {
            const val = parseFloat(line.substring(line.lastIndexOf(" ")+1));
            if (!Number.isNaN(val)) memRss = val;
          }
        }
        const meanLatencyMs = totalCount > 0 ? Math.round((totalSum / totalCount) * 1000) : undefined;
        const successRate = totalCount > 0 ? Math.round((successCount / totalCount) * 10000) / 100 : undefined;
        const cpuPct = uptimeSeconds > 0 ? Math.min(100, Math.round(((cpuUser + cpuSystem) / uptimeSeconds) * 100)) : undefined;
        if (!uptimeSeconds || !Number.isFinite(uptimeSeconds)) uptimeSeconds = Math.round(process.uptime());

        const overallEntries = Array.from(overallBuckets.entries()).map(([le, c]) => [le === '+Inf' ? Infinity : Number(le), Number(c)]).sort((a,b)=>a[0]-b[0]);
        function perc(entries, total, p) { if (!total) return 0; const t = total * p; for (const [le, c] of entries) { if (c >= t) return le; } return 0; }
        const p50ms = Math.round(perc(overallEntries, totalCount, 0.5) * 1000);
        const p90ms = Math.round(perc(overallEntries, totalCount, 0.9) * 1000);
        const p99ms = Math.round(perc(overallEntries, totalCount, 0.99) * 1000);

        const byRouteArr = [];
        for (const [route, buckets] of routeBuckets.entries()) {
          const entries = Array.from(buckets.entries()).map(([le, c]) => [le === '+Inf' ? Infinity : Number(le), Number(c)]).sort((a,b)=>a[0]-b[0]);
          const count = routeCounts.get(route) || 0;
          const p90 = Math.round(perc(entries, count, 0.9) * 1000);
          byRouteArr.push({ route, count, p90Ms: p90 });
        }
        byRouteArr.sort((a,b)=>b.count - a.count);
        const topRoutes = byRouteArr.slice(0, 5);

        performance = {
          documentProcessingTime: meanLatencyMs || 150, // mean
          queryResponseTime: p90ms || meanLatencyMs || 0, // p90 as proxy
          successRate: successRate ?? 0,
          percentiles: { p50: p50ms, p90: p90ms, p99: p99ms },
          _runtime: {
            uptimeSec: uptimeSeconds,
            cpuPercent: cpuPct,
            memoryRssMB: Math.round(memRss / (1024*1024)),
            heapUsedMB: Math.round(process.memoryUsage().heapUsed / (1024*1024)),
            requestsTotal: totalCount
          },
          byRoute: topRoutes
        };
      }
    } catch (e) {
      // Ignore metrics errors; keep dashboard resilient
    }

    // ===== Weekly growth metrics (last 7 days by weekday) =====
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayFromIso = (iso) => DAYS[(Math.max(1, Math.min(7, Number(iso))) - 1)]; // 1..7 => Mon..Sun
    const start7d = new Date();
    start7d.setDate(start7d.getDate() - 6);
    start7d.setHours(0, 0, 0, 0);

    const [userAgg, reportAgg] = await Promise.all([
      User.aggregate([
        { $match: { createdAt: { $gte: start7d } } },
        { $group: { _id: { $isoDayOfWeek: "$createdAt" }, count: { $sum: 1 } } }
      ]).catch(() => []),
      ContactReport.aggregate([
        { $match: { createdAt: { $gte: start7d } } },
        { $group: { _id: { $isoDayOfWeek: "$createdAt" }, count: { $sum: 1 } } }
      ]).catch(() => [])
    ]);

    const weeklyUserGrowth = DAYS.reduce((acc, d) => (acc[d] = 0, acc), {});
    const weeklyReportGrowth = DAYS.reduce((acc, d) => (acc[d] = 0, acc), {});
    userAgg.forEach(row => {
      const day = dayFromIso(row?._id);
      if (day) weeklyUserGrowth[day] = row.count || 0;
    });
    reportAgg.forEach(row => {
      const day = dayFromIso(row?._id);
      if (day) weeklyReportGrowth[day] = row.count || 0;
    });
    
    const stats = {
      totalUsers,
      totalDocuments,
      totalChats,
      totalReports,
      storageUsed,
      conversionRate,
      onlineUsers,
  documentTypes, // Real document types from Atlas
  reportTypes,   // Report status distribution from Atlas
      feedbackSummary, // Positive/Negative feedback counts from Atlas
      userGrowth: "+12%", // Mock data - implement real calculation
      documentGrowth: "+8%",
      chatGrowth: "+15%",
      storageGrowth: storageUsed * 0.1,
      conversionTrend: 95,
      recentActivities,
      performance
    };
    // Attach weekly growth maps
    stats.weeklyUserGrowth = weeklyUserGrowth;
    stats.weeklyReportGrowth = weeklyReportGrowth;
    
    res.json({ stats });
  } catch (error) {
    logger.error({ err: error }, "Admin dashboard error");
    return sendError(res, 500, "Failed to load dashboard data");
  }
});

// Get all users
router.get("/users", verifyToken, isAdmin, async (req, res) => {
  try {
    // Parse and clamp inputs
    const pageRaw = parseInt(req.query.page);
    const limitRaw = parseInt(req.query.limit);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, limitRaw)) : 20;
    const search = req.query.search || "";
    const allowedSortFields = new Set(["createdAt", "name", "email", "isActive", "isAdmin"]);
    const sortByParam = req.query.sortBy || "createdAt";
    const sortBy = allowedSortFields.has(sortByParam) ? sortByParam : "createdAt";
    const sortOrder = req.query.sortOrder === "asc" ? 1 : -1;
    
    const query = search ? {
      $or: [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } }
      ]
    } : {};

    // Total first for pagination
    const totalUsers = await User.countDocuments(query);

    // Compute totals for active and admin users across the entire filtered set
    const totalsAgg = await User.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalActiveUsers: { $sum: { $cond: ["$isActive", 1, 0] } },
          totalAdminUsers: { $sum: { $cond: ["$isAdmin", 1, 0] } }
        }
      }
    ]);
    const totals = {
      totalUsers,
      totalActiveUsers: totalsAgg[0]?.totalActiveUsers || 0,
      totalAdminUsers: totalsAgg[0]?.totalAdminUsers || 0
    };

    const users = await User.find(query)
      .select("-password")
      .sort({ [sortBy]: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const userIds = users.map(u => u._id);

    // Aggregate document counts and total storage per user
    const docsAgg = await Document.aggregate([
      { $match: { user: { $in: userIds } } },
      { $group: { _id: "$user", documentCount: { $sum: 1 }, totalStorage: { $sum: "$size" } } }
    ]);
    const chatsAgg = await Chat.aggregate([
      { $match: { user: { $in: userIds } } },
      { $group: { _id: "$user", chatCount: { $sum: 1 } } }
    ]);

    const docsMap = new Map(docsAgg.map(d => [String(d._id), d]));
    const chatsMap = new Map(chatsAgg.map(c => [String(c._id), c]));

    const usersWithStats = users.map(u => {
      const did = String(u._id);
      const d = docsMap.get(did);
      const c = chatsMap.get(did);
      return {
        ...u,
        stats: {
          documentCount: d?.documentCount || 0,
          chatCount: c?.chatCount || 0,
          totalStorage: d?.totalStorage || 0
        }
      };
    });

    res.json({
      users: usersWithStats,
      pagination: {
        page,
        limit,
        total: totalUsers,
        pages: Math.max(1, Math.ceil(totalUsers / limit))
      },
      totals
    });
  } catch (error) {
    logger.error({ err: error }, "Get users error");
    return sendError(res, 500, "Failed to fetch users");
  }
});

// Get all documents
router.get("/documents", verifyToken, isAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const search = req.query.search || "";
    const type = req.query.type || "";
    const sortBy = req.query.sortBy || "uploadedAt";
    const sortOrder = req.query.sortOrder === "asc" ? 1 : -1;
    
    let query = {};
    
    if (search) {
      query.name = { $regex: search, $options: "i" };
    }
    
    if (type) {
      query.type = type;
    }
    
    const documents = await Document.find(query)
      .populate("user", "username email")
      .select("-data") // Exclude binary data
      .sort({ [sortBy]: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit);
    
    const totalDocuments = await Document.countDocuments(query);
    
    res.json({
      documents,
      pagination: {
        page,
        limit,
        total: totalDocuments,
        pages: Math.ceil(totalDocuments / limit)
      }
    });
  } catch (error) {
    logger.error({ err: error }, "Get documents error");
    return sendError(res, 500, "Failed to fetch documents");
  }
});

// Delete user (admin only)
router.delete("/users/:id", verifyToken, isAdmin, verifyCsrf, validate(idParamSchema), async (req, res) => {
  try {
    const userId = req.validated.params.id;
    
    // Don't allow admin to delete themselves
    if (userId === req.userId) {
      return sendError(res, 400, "Cannot delete your own account");
    }

    // Find user first
    const user = await User.findById(userId).select("avatar");
    if (!user) return sendError(res, 404, "User not found");

    // Retrieve user documents before deletion
    const documents = await Document.find({ user: userId }, { doc_id: 1, _id: 1 }).lean();

    // Delete ChromaDB vectors first
    await deleteDocumentsVectors(documents);

    // Delete associated DocChunks and DocumentTables
    const docIds = documents.map(d => d._id);
    const docStringIds = documents.map(d => d.doc_id).filter(Boolean);
    
    if (docIds.length > 0) {
      const DocChunk = require("../models/DocChunk");
      const DocumentTable = require("../models/DocumentTable");
      await DocChunk.deleteMany({ doc: { $in: docIds } });
      if (docStringIds.length > 0) {
        await DocumentTable.deleteMany({ doc_id: { $in: docStringIds } });
      }
    }

    const UserSession = require("../models/UserSession");
    await UserSession.deleteMany({ userId });

    // Cascade delete user's data from MongoDB
    const [docsRes, chatsRes, contactsRes, userRes] = await Promise.all([
      Document.deleteMany({ user: userId }),
      Chat.deleteMany({ user: userId }),
      ContactReport.deleteMany({ user: userId }),
      User.findByIdAndDelete(userId)
    ]);

    // Best-effort: remove avatar from Cloudinary
    try {
      if (user.avatar) {
        const url = user.avatar;
        const m = /upload\/v\d+\/([^\.]+)\./.exec(url) || /upload\/([^\.]+)\./.exec(url);
        const publicId = m ? m[1] : null;
        if (publicId) await cloudinary.uploader.destroy(publicId, { invalidate: true, resource_type: 'image' });
      }
    } catch (_) { /* ignore avatar cleanup failure */ }

    const deleted = {
      documents: docsRes.deletedCount || 0,
      chats: chatsRes.deletedCount || 0,
      contactReports: contactsRes.deletedCount || 0,
      users: userRes ? 1 : 0
    };

    res.json({ message: "User and associated data deleted successfully", deleted });
  } catch (error) {
    logger.error({ err: error }, "Delete user error");
    return sendError(res, 500, "Failed to delete user");
  }
});

// Delete document (admin only)
router.delete("/documents/:id", verifyToken, isAdmin, verifyCsrf, validate(idParamSchema), async (req, res) => {
  try {
    const documentId = req.validated.params.id;

    const doc = await Document.findById(documentId, "-data");
    if (!doc) {
      return sendError(res, 404, "Document not found");
    }

    // Delete ChromaDB vectors first
    if (doc.doc_id) {
      await deleteDocumentVectors(doc.doc_id);
    }
    
    // Delete associated chats
    await Chat.deleteMany({ document: documentId });

    // Delete associated DocChunks and DocumentTables
    const DocChunk = require("../models/DocChunk");
    await DocChunk.deleteMany({ doc: documentId });
    if (doc.doc_id) {
      const DocumentTable = require("../models/DocumentTable");
      await DocumentTable.deleteMany({ doc_id: doc.doc_id });
    }

    // Delete document from MongoDB
    await Document.deleteOne({ _id: documentId });
    
    res.json({ message: "Document and associated data deleted successfully" });
  } catch (error) {
    logger.error({ err: error, documentId: req.params.id }, "Delete document error");
    return sendError(res, 500, "Failed to delete document");
  }
});

// Toggle user status (activate/deactivate)
router.patch("/users/:id/toggle-status", verifyToken, isAdmin, verifyCsrf, validate(idParamSchema), async (req, res) => {
  try {
    const userId = req.validated.params.id;
    
    // Don't allow admin to deactivate themselves
    if (userId === req.userId) {
      return sendError(res, 400, "Cannot modify your own account status");
    }
    
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return sendError(res, 404, "User not found");
    }
    
    user.isActive = !user.isActive;
    await user.save();
    
    res.json({ 
      message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
      user
    });
  } catch (error) {
    logger.error({ err: error }, "Toggle user status error");
    return sendError(res, 500, "Failed to update user status");
  }
});

// System logs (mock implementation)
router.get("/logs", verifyToken, isAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const level = req.query.level || "";
    
    const recentDocs = await Document.find()
      .select("-data")
      .populate("user", "username")
      .sort({ uploadedAt: -1 })
      .limit(100);
    
    const logs = recentDocs.map((doc, index) => ({
      id: `log_${doc._id}_${index}`,
      timestamp: doc.uploadedAt,
      level: Math.random() > 0.9 ? "error" : Math.random() > 0.7 ? "warning" : "info",
      message: `Document "${doc.name}" processed for user ${doc.user?.username || "unknown"}`,
      source: "document_service",
      details: {
        documentId: doc._id,
        userId: doc.user?._id,
        fileType: doc.type,
        fileSize: doc.size
      }
    }));
    
    // Filter by level if specified
    const filteredLogs = level ? logs.filter(log => log.level === level) : logs;
    
    // Paginate
    const startIndex = (page - 1) * limit;
    const paginatedLogs = filteredLogs.slice(startIndex, startIndex + limit);
    
    res.json({
      logs: paginatedLogs,
      pagination: {
        page,
        limit,
        total: filteredLogs.length,
        pages: Math.ceil(filteredLogs.length / limit)
      }
    });
  } catch (error) {
    logger.error({ err: error }, "Get logs error");
    return sendError(res, 500, "Failed to fetch logs");
  }
});

module.exports = router;

// Below: Contact reports management (admin only)
router.get("/contact-reports", verifyToken, isAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 20));
    const status = req.query.status;
    const search = (req.query.search || "").trim();
    const startDate = req.query.startDate ? new Date(req.query.startDate) : null;
    const endDate = req.query.endDate ? new Date(req.query.endDate) : null;

    const query = {};
    if (status && ["open", "in_progress", "resolved"].includes(status)) {
      query.status = status;
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { subject: { $regex: search, $options: "i" } },
        { message: { $regex: search, $options: "i" } }
      ];
    }
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = startDate;
      if (endDate) {
        // include whole end day
        const e = new Date(endDate);
        e.setHours(23,59,59,999);
        query.createdAt.$lte = e;
      }
    }
    const total = await ContactReport.countDocuments(query);
    const items = await ContactReport.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("user", "name email");

    res.json({
      items,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    logger.error({ err }, "List contact-reports error");
    return sendError(res, 500, "Failed to load contact reports");
  }
});

router.patch("/contact-reports/:id", verifyToken, isAdmin, verifyCsrf, validate(idParamSchema), async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!status || !["open", "in_progress", "resolved"].includes(status)) {
      return sendError(res, 400, "Invalid status");
    }
    const updated = await ContactReport.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true }
    );
    if (!updated) return sendError(res, 404, "Contact report not found");
    res.json({ item: updated });
  } catch (err) {
    logger.error({ err }, "Update contact-report error");
    return sendError(res, 500, "Failed to update contact report");
  }
});

// Delete a contact report
router.delete("/contact-reports/:id", verifyToken, isAdmin, verifyCsrf, validate(idParamSchema), async (req, res) => {
  try {
    const result = await ContactReport.findByIdAndDelete(req.validated.params.id);
    if (!result) return sendError(res, 404, "Contact report not found");
    res.json({ message: "Contact report deleted" });
  } catch (err) {
    logger.error({ err }, "Delete contact-report error");
    return sendError(res, 500, "Failed to delete contact report");
  }
});

// Reports analytics (summary cards)
router.get("/contact-reports/analytics/summary", verifyToken, isAdmin, async (req, res) => {
  try {
    const total = await ContactReport.countDocuments();
    const resolved = await ContactReport.countDocuments({ status: "resolved" });
    const newCount = await ContactReport.countDocuments({ status: "open" });
    // Unread concept: treat 'open' as new/unread; could be refined if you add a 'read' flag
    const unread = newCount;

    // Category via heuristic classification
    const catAgg = await ContactReport.aggregate([
      {
        $project: {
          text: { $concat: [ { $ifNull: ["$subject", ""] }, " ", { $ifNull: ["$message", ""] } ] }
        }
      },
      {
        $project: {
          category: {
            $switch: {
              branches: [
                { case: { $regexMatch: { input: "$text", regex: /bug|error|issue|fail|crash/i } }, then: "bug" },
                { case: { $regexMatch: { input: "$text", regex: /feature|request|enhancement|improvement/i } }, then: "feature" },
                { case: { $regexMatch: { input: "$text", regex: /feedback|suggestion|opinion|comment/i } }, then: "feedback" }
              ],
              default: "other"
            }
          }
        }
      },
      { $group: { _id: "$category", count: { $sum: 1 } } }
    ]);
    const byCategory = { feedback: 0, bug: 0, feature: 0, other: 0 };
    catAgg.forEach(r => { if (byCategory[r._id] !== undefined) byCategory[r._id] = r.count; });

    res.json({ total, resolved, new: newCount, unread, byCategory });
  } catch (err) {
    logger.error({ err }, "Reports summary error");
    return sendError(res, 500, "Failed to load summary");
  }
});

// Reports analytics: time series (day granularity by default)
router.get("/contact-reports/analytics/timeseries", verifyToken, isAdmin, async (req, res) => {
  try {
    const granularity = (req.query.granularity || "day").toLowerCase(); // day|week|month
    const dateFormat = granularity === 'month' ? "%Y-%m" : granularity === 'week' ? "%G-%V" : "%Y-%m-%d";
    const start = req.query.startDate ? new Date(req.query.startDate) : new Date(Date.now() - 6*24*3600*1000);
    const end = req.query.endDate ? new Date(req.query.endDate) : new Date();
    const e = new Date(end); e.setHours(23,59,59,999);

    const series = await ContactReport.aggregate([
      { $match: { createdAt: { $gte: start, $lte: e } } },
      { $group: { _id: { $dateToString: { format: dateFormat, date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);
    res.json({ series });
  } catch (err) {
    logger.error({ err }, "Reports timeseries error");
    return sendError(res, 500, "Failed to load time series");
  }
});