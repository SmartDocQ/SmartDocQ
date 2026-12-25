function deriveBaseFrom(urlStr) {
  if (!urlStr) return null;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

function resolveFlaskBase() {
  const direct =
    process.env.FLASK_BASE_URL ||
    process.env.PY_API_URL ||
    process.env.PY_API_BASE ||
    process.env.FLASK_URL;
  if (direct) return direct.replace(/\/$/, "");

  const fromEndpoint =
    deriveBaseFrom(process.env.FLASK_INDEX_URL) ||
    deriveBaseFrom(process.env.FLASK_ASK_URL) ||
    deriveBaseFrom(process.env.FLASK_REPLACE_TEXT_URL);
  if (fromEndpoint) return fromEndpoint;

  return "http://localhost:5001"; // dev fallback only
}

const FLASK_BASE = resolveFlaskBase();
const FLASK_INDEX_URL = process.env.FLASK_INDEX_URL || `${FLASK_BASE}/api/index-from-atlas`;
const FLASK_ASK_URL = process.env.FLASK_ASK_URL || `${FLASK_BASE}/api/document/ask`;
const FLASK_REPLACE_TEXT_URL = process.env.FLASK_REPLACE_TEXT_URL || `${FLASK_BASE}/api/index/replace-text`;
const FLASK_FETCH_TIMEOUT = Number(process.env.FLASK_FETCH_TIMEOUT || "45") * 1000;

module.exports = {
  deriveBaseFrom,
  resolveFlaskBase,
  FLASK_BASE,
  FLASK_INDEX_URL,
  FLASK_ASK_URL,
  FLASK_REPLACE_TEXT_URL,
  FLASK_FETCH_TIMEOUT,
};
