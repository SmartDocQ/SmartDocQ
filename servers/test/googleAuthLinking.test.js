const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key";
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "test-google-client-id";
process.env.SERVICE_TOKEN = process.env.SERVICE_TOKEN || "test-service-token";
process.env.NODE_ENV = "test";

const User = require("../models/User");
const UserSession = require("../models/UserSession");
const SharedChat = require("../models/SharedChat");
const { googleClient } = require("../services/googleAuthService");
const authRouter = require("../routes/auth");

function createInMemoryApp() {
  const users = [];
  const sessions = [];
  const shares = [];

  const wrapUser = (data) => {
    const doc = {
      _id: data._id || new (require("mongoose").Types.ObjectId)(),
      name: data.name,
      email: data.email,
      emailVerified: Boolean(data.emailVerified),
      password: data.password,
      googleId: data.googleId,
      authProvider: data.authProvider || "local",
      avatar: data.avatar ?? null,
      lastLogin: data.lastLogin ?? null,
      lastPasswordChange: data.lastPasswordChange ?? null,
      passwordChangeCount: data.passwordChangeCount ?? 0,
      passwordChangeWindowStart: data.passwordChangeWindowStart ?? null,
      passwordResetToken: data.passwordResetToken,
      passwordResetExpires: data.passwordResetExpires,
      isAdmin: Boolean(data.isAdmin),
      isActive: data.isActive !== false,
      role: data.role || "user",
      createdAt: data.createdAt || new Date(),
      async save() {
        const idx = users.findIndex((u) => String(u._id) === String(this._id));
        if (idx >= 0) users[idx] = this;
        else users.push(this);
        return this;
      },
    };
    return doc;
  };

  User.findOne = async (query) => {
    if (query.$or) {
      return (
        users.find((u) =>
          query.$or.some((cond) =>
            Object.entries(cond).every(([k, v]) => v !== undefined && u[k] === v)
          )
        ) || null
      );
    }
    if (query.passwordResetToken) {
      return (
        users.find(
          (u) =>
            u.passwordResetToken === query.passwordResetToken &&
            u.passwordResetExpires &&
            u.passwordResetExpires > query.passwordResetExpires.$gt
        ) || null
      );
    }
    return (
      users.find((u) =>
        Object.entries(query).every(([k, v]) => String(u[k]) === String(v))
      ) || null
    );
  };

  User.findById = async (id) =>
    users.find((u) => String(u._id) === String(id)) || null;

  // Intercept `new User(...)` via User.prototype.save? No, mock User constructor isn't needed if tests seed `users` via wrapUser,
  // except for new user creation; let's attach save on User.prototype just in case.
  UserSession.prototype.save = async function () {
    if (!this._id) this._id = new (require("mongoose").Types.ObjectId)();
    const idx = sessions.findIndex((s) => String(s._id) === String(this._id));
    if (idx >= 0) sessions[idx] = this;
    else sessions.push(this);
    return this;
  };
  UserSession.create = async (doc) => {
    const record = {
      _id: new (require("mongoose").Types.ObjectId)(),
      ...doc,
    };
    sessions.push(record);
    return record;
  };
  UserSession.findOne = async (query) =>
    sessions.find(
      (s) =>
        String(s._id) === String(query._id) &&
        String(s.userId) === String(query.userId) &&
        s.isActive === query.isActive
    ) || null;
  UserSession.updateOne = async (query, update) => {
    const s = sessions.find((item) => String(item._id) === String(query._id));
    if (s && update?.$set) Object.assign(s, update.$set);
    return { modifiedCount: s ? 1 : 0 };
  };
  UserSession.deleteMany = async (query) => {
    let deletedCount = 0;
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (String(sessions[i].userId) === String(query.userId)) {
        sessions.splice(i, 1);
        deletedCount++;
      }
    }
    return { deletedCount };
  };
  UserSession.updateMany = async (query, update) => {
    let modifiedCount = 0;
    for (const s of sessions) {
      const sameUser = String(s.userId) === String(query.userId);
      const excluded = query._id?.$ne && String(s._id) === String(query._id.$ne);
      if (sameUser && !excluded) {
        Object.assign(s, update.$set || {});
        modifiedCount++;
      }
    }
    return { modifiedCount };
  };

  SharedChat.deleteMany = async (query) => {
    let deletedCount = 0;
    for (let i = shares.length - 1; i >= 0; i--) {
      if (String(shares[i].createdBy) === String(query.createdBy)) {
        shares.splice(i, 1);
        deletedCount++;
      }
    }
    return { deletedCount };
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", authRouter);

  return { app, users, sessions, shares, wrapUser };
}

function extractCookieHeader(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (list.length) return list.map((c) => c.split(";")[0]).join("; ");
  return res.headers.get("set-cookie") || "";
}

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Google account linking, email verification, and password reset", async (t) => {
  const originals = {
    findOne: User.findOne,
    findById: User.findById,
    sessionCreate: UserSession.create,
    sessionSave: UserSession.prototype.save,
    sessionFindOne: UserSession.findOne,
    sessionUpdateOne: UserSession.updateOne,
    sessionDeleteMany: UserSession.deleteMany,
    sessionUpdateMany: UserSession.updateMany,
    shareDeleteMany: SharedChat.deleteMany,
    verifyIdToken: googleClient.verifyIdToken,
  };

  t.after(() => {
    User.findOne = originals.findOne;
    User.findById = originals.findById;
    UserSession.create = originals.sessionCreate;
    UserSession.prototype.save = originals.sessionSave;
    UserSession.findOne = originals.sessionFindOne;
    UserSession.updateOne = originals.sessionUpdateOne;
    UserSession.deleteMany = originals.sessionDeleteMany;
    UserSession.updateMany = originals.sessionUpdateMany;
    SharedChat.deleteMany = originals.shareDeleteMany;
    googleClient.verifyIdToken = originals.verifyIdToken;
  });

  await t.test("rejects Google token when email_verified is false", async () => {
    const { app } = createInMemoryApp();
    googleClient.verifyIdToken = async () => ({
      getPayload: () => ({
        sub: "g-unverified",
        email: "victim@example.com",
        email_verified: false,
        name: "Victim",
      }),
    });

    const { server, baseUrl } = await startServer(app);
    try {
      const res = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: "fake-token" }),
      });
      assert.strictEqual(res.status, 403);
      const body = await res.json();
      assert.match(body.message, /not verified/i);
    } finally {
      server.close();
    }
  });

  await t.test(
    "unverified account linked via Google removes password, rejects old sessions, clears shares/reset tokens, and allows setting a new password",
    async () => {
      const { app, users, sessions, shares, wrapUser } = createInMemoryApp();
      const oldPassword = "OldPassword1!";
      const passwordHash = await bcrypt.hash(oldPassword, 10);

      const user = wrapUser({
        name: "Alice",
        email: "alice@example.com",
        emailVerified: false,
        password: passwordHash,
        passwordResetToken: "old-reset-hash",
        passwordResetExpires: new Date(Date.now() + 60000),
      });
      users.push(user);
      shares.push({ shareId: "share-1", createdBy: user._id });

      googleClient.verifyIdToken = async () => ({
        getPayload: () => ({
          sub: "google-alice-123",
          email: "alice@example.com",
          email_verified: true,
          name: "Alice",
        }),
      });

      const { server, baseUrl } = await startServer(app);
      try {
        // 1. Log in with old password before Google linking to obtain an old session cookie
        const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "alice@example.com", password: oldPassword }),
        });
        assert.strictEqual(oldLoginRes.status, 200);
        const oldCookie = extractCookieHeader(oldLoginRes);
        assert.ok(oldCookie, "expected auth cookie from initial login");
        assert.strictEqual(sessions.length, 1);

        // 2. Link via Google Sign-In
        const googleRes = await fetch(`${baseUrl}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "valid-google-token" }),
        });
        assert.strictEqual(googleRes.status, 200);
        const googleBody = await googleRes.json();
        assert.strictEqual(googleBody.passwordRemoved, true);
        assert.match(googleBody.message, /password was removed/i);

        const newCookie = extractCookieHeader(googleRes);
        const csrfToken = googleBody.csrfToken;
        assert.ok(newCookie && csrfToken, "expected new session cookie and csrfToken");

        // Verify unverified account cleanup
        assert.strictEqual(user.emailVerified, true);
        assert.strictEqual(user.googleId, "google-alice-123");
        assert.strictEqual(user.password, undefined);
        assert.strictEqual(user.passwordResetToken, undefined);
        assert.strictEqual(user.passwordResetExpires, undefined);
        assert.strictEqual(shares.length, 0);
        assert.strictEqual(sessions.length, 1, "only new Google session should remain");

        // 3. Old password must no longer work
        const retryOldLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "alice@example.com", password: oldPassword }),
        });
        assert.strictEqual(retryOldLogin.status, 400);

        // 4. Old session must be rejected by verifyToken
        const oldSessionCheck = await fetch(`${baseUrl}/api/auth/csrf`, {
          headers: { Cookie: oldCookie },
        });
        assert.strictEqual(oldSessionCheck.status, 401);

        // 5. User can set a new password while signed in with the new Google session
        const newPassword = "NewPassword2@";
        const setPwRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: newCookie,
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({ password: newPassword }),
        });
        assert.strictEqual(setPwRes.status, 200);

        const newLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "alice@example.com", password: newPassword }),
        });
        assert.strictEqual(newLoginRes.status, 200);
      } finally {
        server.close();
      }
    }
  );

  await t.test("verified account keeps its password and shares after Google linking", async () => {
    const { app, users, shares, wrapUser } = createInMemoryApp();
    const existingPassword = "VerifiedPass1!";
    const passwordHash = await bcrypt.hash(existingPassword, 10);

    const user = wrapUser({
      name: "Bob",
      email: "bob@example.com",
      emailVerified: true,
      password: passwordHash,
    });
    users.push(user);
    shares.push({ shareId: "share-bob", createdBy: user._id });

    googleClient.verifyIdToken = async () => ({
      getPayload: () => ({
        sub: "google-bob-456",
        email: "bob@example.com",
        email_verified: true,
        name: "Bob",
      }),
    });

    const { server, baseUrl } = await startServer(app);
    try {
      const googleRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: "valid-google-token" }),
      });
      assert.strictEqual(googleRes.status, 200);
      const googleBody = await googleRes.json();
      assert.strictEqual(googleBody.passwordRemoved, false);

      assert.strictEqual(user.googleId, "google-bob-456");
      assert.strictEqual(user.password, passwordHash);
      assert.strictEqual(shares.length, 1);

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: existingPassword }),
      });
      assert.strictEqual(loginRes.status, 200);
    } finally {
      server.close();
    }
  });

  await t.test("successful password reset sets emailVerified true", async () => {
    const { app, users, wrapUser } = createInMemoryApp();
    const rawToken = "a".repeat(64);
    const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");

    const user = wrapUser({
      name: "Carol",
      email: "carol@example.com",
      emailVerified: false,
      password: await bcrypt.hash("InitialPass1!", 10),
      passwordResetToken: hashedToken,
      passwordResetExpires: new Date(Date.now() + 60000),
    });
    users.push(user);

    const { server, baseUrl } = await startServer(app);
    try {
      const res = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: rawToken, password: "ResetPass2@" }),
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(user.emailVerified, true);
      assert.strictEqual(user.passwordResetToken, undefined);
    } finally {
      server.close();
    }
  });

  await t.test(
    "existing account with googleId, password, and emailVerified false runs cleanup when sub and email match",
    async () => {
      const { app, users, sessions, shares, wrapUser } = createInMemoryApp();
      const oldPassword = "ExistingPassword1!";
      const user = wrapUser({
        name: "Dave",
        email: "dave@example.com",
        emailVerified: false,
        googleId: "google-dave-789",
        authProvider: "google",
        password: await bcrypt.hash(oldPassword, 10),
        passwordResetToken: "dave-reset-token",
        passwordResetExpires: new Date(Date.now() + 60000),
      });
      users.push(user);
      shares.push({ shareId: "share-dave", createdBy: user._id });

      googleClient.verifyIdToken = async () => ({
        getPayload: () => ({
          sub: "google-dave-789",
          email: "dave@example.com",
          email_verified: true,
          name: "Dave",
        }),
      });

      const { server, baseUrl } = await startServer(app);
      try {
        const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "dave@example.com", password: oldPassword }),
        });
        assert.strictEqual(oldLoginRes.status, 200);
        const oldCookie = extractCookieHeader(oldLoginRes);

        const googleRes = await fetch(`${baseUrl}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "valid-google-token" }),
        });
        assert.strictEqual(googleRes.status, 200);
        const googleBody = await googleRes.json();
        assert.strictEqual(googleBody.passwordRemoved, true);

        assert.strictEqual(user.emailVerified, true);
        assert.strictEqual(user.password, undefined);
        assert.strictEqual(user.passwordResetToken, undefined);
        assert.strictEqual(user.passwordResetExpires, undefined);
        assert.strictEqual(shares.length, 0);
        assert.strictEqual(sessions.length, 1);

        const retryOldLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "dave@example.com", password: oldPassword }),
        });
        assert.strictEqual(retryOldLogin.status, 400);

        const oldSessionCheck = await fetch(`${baseUrl}/api/auth/csrf`, {
          headers: { Cookie: oldCookie },
        });
        assert.strictEqual(oldSessionCheck.status, 401);
      } finally {
        server.close();
      }
    }
  );

  await t.test(
    "PUT /api/auth/me changing email resets emailVerified and unlinks googleId, and blocks setting emailVerified directly",
    async () => {
      const { app, users, wrapUser } = createInMemoryApp();
      const user = wrapUser({
        name: "Eve",
        email: "eve@example.com",
        emailVerified: true,
        googleId: "google-eve-999",
        authProvider: "google",
        password: await bcrypt.hash("EvePass1!", 10),
      });
      users.push(user);

      googleClient.verifyIdToken = async () => ({
        getPayload: () => ({
          sub: "google-eve-999",
          email: "eve@example.com",
          email_verified: true,
          name: "Eve",
        }),
      });

      const { server, baseUrl } = await startServer(app);
      try {
        const googleRes = await fetch(`${baseUrl}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "valid-google-token" }),
        });
        assert.strictEqual(googleRes.status, 200);
        const cookie = extractCookieHeader(googleRes);
        const { csrfToken } = await googleRes.json();

        // Direct emailVerified injection must be rejected
        const injectRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({ emailVerified: false }),
        });
        assert.strictEqual(injectRes.status, 400);

        // Changing email resets emailVerified and unlinks googleId
        const updateRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({ email: "eve.new@example.com" }),
        });
        assert.strictEqual(updateRes.status, 200);
        const updateBody = await updateRes.json();
        assert.strictEqual(updateBody.user.emailVerified, false);
        assert.strictEqual(user.email, "eve.new@example.com");
        assert.strictEqual(user.emailVerified, false);
        assert.strictEqual(user.googleId, undefined);
        assert.strictEqual(user.authProvider, "local");
      } finally {
        server.close();
      }
    }
  );

  await t.test(
    "user with no password cannot change email in PUT /api/auth/me until setting a password",
    async () => {
      const { app, users, wrapUser } = createInMemoryApp();
      const user = wrapUser({
        name: "Frank",
        email: "frank@example.com",
        emailVerified: true,
        googleId: "google-frank-111",
        authProvider: "google",
        password: undefined,
      });
      users.push(user);

      googleClient.verifyIdToken = async () => ({
        getPayload: () => ({
          sub: "google-frank-111",
          email: "frank@example.com",
          email_verified: true,
          name: "Frank",
        }),
      });

      const { server, baseUrl } = await startServer(app);
      try {
        const googleRes = await fetch(`${baseUrl}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential: "valid-google-token" }),
        });
        assert.strictEqual(googleRes.status, 200);
        const cookie = extractCookieHeader(googleRes);
        const googleBody = await googleRes.json();
        assert.strictEqual(googleBody.user.hasPassword, false);
        assert.strictEqual("password" in googleBody.user, false);

        const verifyBeforeRes = await fetch(`${baseUrl}/api/auth/verify`, {
          headers: { Cookie: cookie },
        });
        assert.strictEqual(verifyBeforeRes.status, 200);
        const verifyBeforeBody = await verifyBeforeRes.json();
        assert.strictEqual(verifyBeforeBody.hasPassword, false);
        assert.strictEqual("password" in verifyBeforeBody, false);

        const blockedRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": googleBody.csrfToken,
          },
          body: JSON.stringify({ email: "frank.new@example.com" }),
        });
        assert.strictEqual(blockedRes.status, 400);
        const blockedBody = await blockedRes.json();
        assert.match(blockedBody.message, /set a password first/i);
        assert.strictEqual(user.email, "frank@example.com");

        // Set a password first, then email change succeeds
        const setPwRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": googleBody.csrfToken,
          },
          body: JSON.stringify({ password: "FrankPass1!" }),
        });
        assert.strictEqual(setPwRes.status, 200);
        const setPwBody = await setPwRes.json();
        assert.strictEqual(setPwBody.user.hasPassword, true);
        assert.strictEqual("password" in setPwBody.user, false);

        const verifyAfterRes = await fetch(`${baseUrl}/api/auth/verify`, {
          headers: { Cookie: cookie },
        });
        assert.strictEqual(verifyAfterRes.status, 200);
        const verifyAfterBody = await verifyAfterRes.json();
        assert.strictEqual(verifyAfterBody.hasPassword, true);
        assert.strictEqual("password" in verifyAfterBody, false);

        const allowedRes = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            "X-CSRF-Token": googleBody.csrfToken,
          },
          body: JSON.stringify({ email: "frank.new@example.com" }),
        });
        assert.strictEqual(allowedRes.status, 200);
        assert.strictEqual(user.email, "frank.new@example.com");
      } finally {
        server.close();
      }
    }
  );
});
