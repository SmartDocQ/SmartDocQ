const test = require("node:test");
const assert = require("node:assert");

const { deriveBaseFrom, resolveFlaskBase } = require("../utils/flaskConfig");

const ENV_KEYS = [
  "FLASK_BASE_URL",
  "PY_API_URL",
  "PY_API_BASE",
  "FLASK_URL",
  "FLASK_INDEX_URL",
  "FLASK_ASK_URL",
  "FLASK_REPLACE_TEXT_URL",
];

function clearFlaskEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

test("flaskConfig URL resolution and precedence", async (t) => {
  const savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }

  t.beforeEach(() => {
    clearFlaskEnv();
  });

  t.afterEach(() => {
    clearFlaskEnv();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      }
    }
  });

  await t.test("falls back to http://localhost:5001 when no env vars are set", () => {
    assert.strictEqual(resolveFlaskBase(), "http://localhost:5001");
  });

  await t.test("enforces direct variable precedence and strips trailing slash", () => {
    process.env.FLASK_URL = "https://flask-url.example.com/";
    assert.strictEqual(resolveFlaskBase(), "https://flask-url.example.com");

    process.env.PY_API_BASE = "https://py-api-base.example.com/";
    assert.strictEqual(resolveFlaskBase(), "https://py-api-base.example.com");

    process.env.PY_API_URL = "https://py-api-url.example.com/";
    assert.strictEqual(resolveFlaskBase(), "https://py-api-url.example.com");

    process.env.FLASK_BASE_URL = "https://flask-base-url.example.com/";
    assert.strictEqual(resolveFlaskBase(), "https://flask-base-url.example.com");
  });

  await t.test("derives origin from FLASK_INDEX_URL and FLASK_ASK_URL with precedence", () => {
    process.env.FLASK_ASK_URL = "https://ask-host.example.com/api/document/ask";
    assert.strictEqual(resolveFlaskBase(), "https://ask-host.example.com");

    process.env.FLASK_INDEX_URL = "https://index-host.example.com:8443/api/index-from-atlas";
    assert.strictEqual(resolveFlaskBase(), "https://index-host.example.com:8443");

    // Direct base variable overrides endpoint-derived URLs
    process.env.FLASK_BASE_URL = "https://direct.example.com/";
    assert.strictEqual(resolveFlaskBase(), "https://direct.example.com");
  });

  await t.test("rejects invalid and non-HTTP/HTTPS URLs", () => {
    assert.strictEqual(deriveBaseFrom(""), null);
    assert.strictEqual(deriveBaseFrom("not-a-valid-url"), null);
    assert.strictEqual(deriveBaseFrom("/api/index-from-atlas"), null);
    assert.strictEqual(deriveBaseFrom("ftp://files.example.com/api"), null);
    assert.strictEqual(deriveBaseFrom("file:///etc/passwd"), null);
    assert.strictEqual(deriveBaseFrom("javascript:alert(1)"), null);

    // Invalid/non-HTTP FLASK_INDEX_URL falls through to valid FLASK_ASK_URL
    process.env.FLASK_INDEX_URL = "ftp://invalid-scheme.example.com/api/index";
    process.env.FLASK_ASK_URL = "http://valid-ask.example.com:5001/api/document/ask";
    assert.strictEqual(resolveFlaskBase(), "http://valid-ask.example.com:5001");

    // If all endpoint URLs are invalid/non-HTTP, falls back to localhost
    process.env.FLASK_INDEX_URL = "not-a-url";
    process.env.FLASK_ASK_URL = "file:///local/path";
    assert.strictEqual(resolveFlaskBase(), "http://localhost:5001");
  });
});
