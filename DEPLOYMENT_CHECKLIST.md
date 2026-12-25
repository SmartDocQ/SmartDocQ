# SmartDocQ Deployment Checklist

This checklist lets you deploy without running anything locally.

## 1) Frontend (my-app on Vercel)
- Project settings → Environment Variables:
  - REACT_APP_API_URL = https://<your-node-api-domain>
- Build & Output Settings:
  - Framework Preset: Create React App
  - Root Directory: my-app
- Redeploy.

### Production Security Headers
Configure the frontend to send the following HTTP security headers:

- **Content-Security-Policy (CSP)**
- **Cross-Origin-Opener-Policy** (`same-origin-allow-popups` for Google OAuth)
- **X-Frame-Options** (`DENY`)
- **Referrer-Policy** (`strict-origin-when-cross-origin`)
- **X-Content-Type-Options** (`nosniff`)
- **Permissions-Policy** (disable unused browser features)

These can be configured through `vercel.json`.

## 2) Node API (servers/) on your host (Render, Railway, Azure App Service)
- Start command: `npm start`
- Install command: `npm install`
- Environment Variables:
  - PORT = 5000 (or platform default)
  - MONGO_URI = mongodb+srv://<user>:<pass>@<cluster>/<db>?retryWrites=true&w=majority
  - JWT_SECRET = <strong-secret>
  - FRONTEND_ORIGINS = https://<your-vercel-domain> (Avoid wildcards like *.vercel.app in production to prevent subdomains hijacking)
  - FRONTEND_URL = https://<your-vercel-domain> (used to generate password-reset links in emails)
  - SERVICE_TOKEN = <shared-strong-secret>
  - MAIL_USER = your-gmail-address@gmail.com
  - MAIL_PASS = your-gmail-app-password (16-character App Password)
  - GOOGLE_CLIENT_ID = <your-google-oauth-client-id>
  - CLOUDINARY_CLOUD_NAME = (optional)
  - CLOUDINARY_API_KEY = (optional)
  - CLOUDINARY_API_SECRET = (optional)
  - CLOUDINARY_AVATAR_FOLDER = smartdoc/avatars (optional)
  - FLASK_ASK_URL = https://<your-flask-domain>/api/document/ask
  - FLASK_INDEX_URL = https://<your-flask-domain>/api/index-from-atlas
  - FLASK_INDEX_TIMEOUT_MS = 480000 (optional; 8 minutes, below the 10-minute watchdog)
- After deploy, check: GET https://<your-node-api-domain>/healthz → { "status": "ok" }.

## 3) Flask service (backend/) on your host
- Build: `pip install -r requirements.txt`
- Start command (Gunicorn): `gunicorn main:app --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:$PORT`
- Environment Variables:
  - PORT = 5001 (or platform default)
  - FRONTEND_ORIGINS = https://<your-vercel-domain> (Avoid wildcards in production)
  - NODE_BASE_URL = https://<your-node-api-domain>
  - SERVICE_TOKEN = <same-as-Node>
  - GEMINI_API_KEY = <your-google-generative-ai-key>
  - GROQ_API_KEY = <your-groq-api-key>
  - TEXT_MODEL = models/gemini-3.5-flash-lite (optional)
  - GROQ_MODEL = openai/gpt-oss-120b (optional)
  - EMBED_MODEL = models/gemini-embedding-2 (optional)
  - LLM_BATCH_TOTAL_TIMEOUT = 25 (optional; shared deadline for quiz/flashcards/summary)
  - CHROMA_DB_PATH = /var/data/chroma_db (recommended when using a persistent disk)
- Network Isolation (Best Practice): For production deployments (e.g. AWS VPC, Render Private Network, Docker internal network), deploy the Flask AI service on a private internal network (VPC / internal container network), accessible only from the Node.js API gateway (or other explicitly authorized internal services). The `SERVICE_TOKEN` acts as defense-in-depth application authentication, but network-level isolation prevents direct Internet access to AI endpoints.
- After deploy, check: GET https://<your-flask-domain>/healthz → { "status": "ok" }.

## 4) Order of operations
1. Deploy Node API; confirm /healthz.
2. Deploy Flask; confirm /healthz.
3. Update Vercel envs; redeploy frontend.

## 5) Quick verifications (no local required)
- Upload a `.docx` or `.pdf` document → Node returns `201` immediately and indexes in the background; `UploadPage` polls `GET /api/document/:id/status` until `"done"` (or `"awaiting-consent"` / `"failed"`), then opens preview and chat.
- Check My Documents list → `processingStatus` moves from `"queued"` → `"indexing"` → `"done"` (`.docx` renders client-side via `docx-preview`).
- Open Chat on a document → ask a question → response from Flask.

## 6) Troubleshooting
- CORS/CSRF errors: ensure FRONTEND_ORIGINS includes your exact Vercel URL (recommended) or specific domain list.
- 401/403 from Flask doc download: SERVICE_TOKEN must match on Node and Flask.
- Indexing timeouts or failures: confirm `FLASK_INDEX_URL` is reachable and `FLASK_INDEX_TIMEOUT_MS` (default `480000` ms) is below the 10-minute watchdog; failed jobs can be retried via **Try again** (`POST /api/document/:id/retry`).
- Password reset email not received:
  - Ensure Gmail account has 2FA and you use an App Password for MAIL_PASS.
  - Some hosts block SMTP egress. The API responds immediately, but emails may fail silently; check server logs for `Forgot-password sendMail failed` errors.
  - Verify `MAIL_USER`, `MAIL_PASS`, and `FRONTEND_URL` are set correctly in your Node service env.

### Render-specific (persistent ChromaDB)
- Add a Persistent Disk to the Flask service (e.g., size 1–5 GB) and mount it at `/var/data`.
- Set env var `CHROMA_DB_PATH=/var/data/chroma_db`.
- Redeploy. Your embeddings will persist across restarts.

Keep servers/.env.example and backend/.env.example as references for all variables.
