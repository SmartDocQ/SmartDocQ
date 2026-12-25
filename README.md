<div align="center">

# SmartDocQ — AI Document Assistant

**Full-stack document intelligence platform for uploading, indexing, searching, editing, and querying documents.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-smartdocq.vercel.app-0F172A?style=for-the-badge&logo=vercel&logoColor=white)](https://smartdocq.vercel.app)
[![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](#technology-stack)
[![Node.js](https://img.shields.io/badge/Express-5-064E3B?style=for-the-badge&logo=node.js&logoColor=white)](#technology-stack)
[![Flask](https://img.shields.io/badge/Flask-3-1E1B4B?style=for-the-badge&logo=flask&logoColor=white)](#technology-stack)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](#technology-stack)
[![ChromaDB](https://img.shields.io/badge/ChromaDB-Vectors-F59E0B?style=for-the-badge)](#technology-stack)

[Features](#features) · [Architecture](#system-architecture) · [Tech Stack](#technology-stack) · [Indexing Pipeline](#pdf-indexing-pipeline) · [Benchmarks](#benchmarking) · [Local Setup](#local-setup-instructions) · [Contributors](#contributors)

</div>

---

SmartDocQ combines semantic vector retrieval, BM25 lexical search, and Reciprocal Rank Fusion (RRF), with a task-aware LLM routing layer for generation and provider fallback.

## Features

| Core AI Features | Indexing & Retrieval |
| :--- | :--- |
| **AI-Powered Chat** — Hybrid RAG-based question answering using Vector Search + BM25 + RRF Fusion. | **Contextual Document Embeddings** — Prepend document title, hierarchical headings, and page ranges before embedding, improving retrieval quality while preserving the original chunk text for generation. |
| **Interactive Spreadsheet Editing** — Edit CSV and Excel (XLSX) documents directly in the browser. SmartDocQ incrementally synchronizes affected table and paragraph chunks without rebuilding the entire document index. | **Multi-Format Support** — Upload and process PDF, DOCX, TXT, CSV, and XLSX files. |
| **Quiz Generation** — Automatic creation of multiple-choice, true/false, and short-answer questions from active document chunks, with strict option validation and partial-result support on timeouts. | **Token-Aware Chunking** — Heading-aware section tracing and token bounds packing with tiktoken. |
| **Flashcard Creation** — Smart extraction of key concepts and definitions for effective learning and revision, with partial-result support if the request deadline is reached. | **Hybrid Retrieval** — Dense vector search + version-isolated BM25 lexical search combined with Reciprocal Rank Fusion (RRF, $k=60$). |
| **Text Summarization** — Concise summaries of document content for quick comprehension. | **Spreadsheet-Aware Indexing** — Cell-level incremental sync updates affected semantic vectors and lexical indexes without full re-indexing. |
| **Live Tutor** — Interactive whiteboard lessons with step-by-step narration, voice synthesis (mute/unmute without losing step progress), and voice/text follow-up questions. | **Atomic Shadow Indexing** — Versioned builds with compare-and-swap (CAS) activation and automated rollback. |
| **Mobile-First Workspace** — Touch-friendly slide-over document drawer, single-header mobile chat with `"⋯"` menu, full-screen portal preview with pinch/double-tap zoom, and responsive study modals. | **Index-State Bloom Filter** — Process-local Counting Bloom filter for non-authoritative fast negative rejection. |

### Security

- **HTTP-only Cookie Authentication**: JWT session tokens are stored in HTTP-only cookies and validated against server-side session state, with role-based access control.
- **CSRF Protection**: State-changing requests use CSRF protection with Origin/Referer validation.
- **Server-Side Input Validation**: API inputs are validated before business logic or database access.
- **Authentication & Rate Limiting**: Authentication and sensitive endpoints use dedicated rate limits and authorization controls.
- **Internal AI Service Authentication**: Browser clients cannot directly access Flask; protected AI routes require a shared `SERVICE_TOKEN`.
- **Sensitive-Data Detection & Consent**: Detects sensitive information such as Aadhaar, PAN, credit cards, emails, and phone numbers and requires durable MongoDB-backed consent before indexing, chat, quiz, flashcard, or tutor access.
- **Prompt Injection & Context Sanitization**: User questions are checked against injection/jailbreak heuristics, while retrieved document content is treated as untrusted input, sanitized (`sanitize_context`), and wrapped in `<CONTEXT>` tags before LLM processing.
- **Document Hashing & Deduplication**: SHA-256 document fingerprints prevent unnecessary duplicate processing.

> [!NOTE]
> Detailed security architecture, implementation, threat considerations, and testing are documented in [`SECURITY.md`](SECURITY.md).

### Administration

- **User Management**: Comprehensive admin dashboard for user oversight and role assignment.
- **Document Analytics**: Track document uploads, processing status, and usage statistics.
- **Report Management**: Handle user feedback and support inquiries efficiently.
- **System Monitoring**: Structured logging of HTTP requests and security events (Pino), Prometheus metrics counters, health checks, and background watchdog maintenance jobs.

---

## System Architecture

```mermaid
graph TD
    %% Styles
    classDef client fill:#1E293B,stroke:#38BDF8,stroke-width:2px,color:#F8FAFC;
    classDef business fill:#064E3B,stroke:#34D399,stroke-width:2px,color:#F0FDF4;
    classDef aiservice fill:#1E1B4B,stroke:#818CF8,stroke-width:2px,color:#EEF2FF;
    classDef storage fill:#451A03,stroke:#F59E0B,stroke-width:2px,color:#FFFBEB;
    classDef external fill:#14532D,stroke:#4ADE80,stroke-width:2px,color:#F0FDF4;

    %% Client Layer
    subgraph Client_Layer ["Presentation Layer"]
        ReactSPA["React SPA<br/>(i18next / GSAP / Lottie)"]:::client
    end

    %% Business Logic Layer
    subgraph Middleware_Layer ["Business Logic Layer (Express Server)"]
        ExpressRouter["Express API Router<br/>(Session & Auth Validation)<br/>(CSRF Protection)<br/>(Rate Limiting)<br/>(Structured Logging)<br/>(Service Token Proxy)"]:::business
        AuthGuard["Auth & Session Middleware<br/>(JWT httpOnly Cookie + UserSession Validation)"]:::business
        ZodValidator["Input Validation<br/>(Zod Schemas)"]:::business
        MongooseDB["Mongoose ODM<br/>(User, Document, Chat, DocChunk models)"]:::business
    end

    %% AI Processing Layer
    subgraph AI_Layer ["AI Processing Layer (Flask Service)"]
        FlaskApp["Flask API Router<br/>(/api/index-from-atlas, /api/document/ask)"]:::aiservice
        Parser["Document Parser & Table Extractor<br/>(PyMuPDF4LLM → Markdown → Block Parser → Chunker)"]:::aiservice
        IndexSynchronizer["Index Synchronizer<br/>(Incremental Cell Edit Sync)"]:::aiservice
        ShadowVersionManager["Shadow Version Manager<br/>(CAS Activation & Rollbacks)"]:::aiservice
        RetrievalPipeline["Hybrid Retrieval Engine<br/>(Vector Search + BM25 + RRF)"]:::aiservice
        Sanitizer["Prompt Injection Sanitizer<br/>(sanitize_context)"]:::aiservice
        LLMRouter["LLM Router<br/>(Task-aware Routing)<br/>(Provider Fallback)<br/>(Model Fallback)<br/>(Timeout Budgeting)"]:::aiservice
    end

    %% Storage Layer
    subgraph Storage_Layer ["Data & Storage Layer"]
        MongoDB["MongoDB Atlas (Cloud)<br/>(Accounts, Metadata, Binary Files, Chunks)"]:::storage
        ChromaDB["ChromaDB (Local Disk)<br/>(Vector embeddings & metadata)"]:::storage
        BM25Cache["BM25 Index (In-Memory)<br/>(Tokenized Lexical Cache)"]:::storage
    end

    %% External
    subgraph External_APIs ["External API Layer"]
        LLM_APIs["Multi-Provider LLM APIs<br/>(Gemini / Groq)"]:::external
    end

    %% Flow/Connections
    ReactSPA <-->|"HTTPS API Calls<br/>(JWT Cookie + X-CSRF-Token)"| AuthGuard
    AuthGuard --> ZodValidator
    ZodValidator --> ExpressRouter
    
    ExpressRouter <-->|"CRUD Operations"| MongooseDB
    MongooseDB <-->|"TCP / Driver"| MongoDB
    
    ExpressRouter -->|"Server-to-Server POST<br/>(Service Token Auth)"| FlaskApp
    
    FlaskApp --> Parser
    Parser --> ShadowVersionManager
    FlaskApp --> IndexSynchronizer
    IndexSynchronizer --> ShadowVersionManager
    ShadowVersionManager --> RetrievalPipeline
    RetrievalPipeline --> Sanitizer
    
    FlaskApp <-->|"Download Document Binary"| ExpressRouter
    
    FlaskApp <-->|"Vector query / write"| ChromaDB
    RetrievalPipeline <-->|"Lexical query"| BM25Cache
    
    FlaskApp --> LLMRouter
    LLMRouter <-->|"HTTPS / REST"| LLM_APIs
```

---

## Technology Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Frontend** | **React 19**, React Router 7, i18next, GSAP, Lottie, Focus Trap React |
| **Backend (Node.js)** | **Node.js & Express 5**, Mongoose 8 ODM, Pino logging, Helmet, compression, express-rate-limit, JWT (`httpOnly` cookie + `UserSession` validation) |
| **AI & Retrieval (Python / Flask)** | **Flask 3**, task-aware LLM Router (with provider & model fallback), ChromaDB (`gemini-embedding-2`), in-memory BM25 lexical search, Reciprocal Rank Fusion (RRF, $k=60$) |
| **Document Processing** | **PyMuPDF4LLM & PyMuPDF (`fitz`)**, **PyPDF2** (backup plain-text PDF parser), **python-docx & openpyxl** (Word & Excel parsing), **tiktoken** (BPE token packing & chunking bounds) |
| **Primary Storage** | **MongoDB Atlas** (user accounts, document metadata, file chunks, server session state), **ChromaDB** (local persistent vector database) |

---

## PDF Indexing Pipeline

SmartDocQ processes PDF documents through a multi-stage indexing pipeline:

```mermaid
flowchart TD
    A([PDF Upload])
    --> B["Three-tier Extraction Chain\n(PyMuPDF4LLM → PyMuPDF → PyPDF2 fallback)"]
    --> C["Markdown Normalization\n(Bulleted fixes, noise removals, line merging)"]
    --> D["Extensible Block Parsing\n(Paragraph, List, Table, Code, Blockquote blocks)"]
    --> E["Heading Extraction\n(H1–H5 nested path extraction)"]
    --> F["Section-aware Chunking\n(Isolated table/code chunks, snapped text bounds)"]
    --> G["Token-aware Packing\n(tiktoken bounds packing with overlap bounds mapping)"]
    --> H["Contextual Headers\n(Prepending Document, Section, Subsection, Page Range)"]
    --> I["Gemini Embeddings\n(models/gemini-embedding-2)"]
    --> J[("ChromaDB Storage\nClean text documents + detailed metadata")]
```

---

## Index Lifecycle Management

SmartDocQ uses versioned shadow indexes to safely evolve embeddings and indexing logic without interrupting retrieval.

Each generation tracks the embedding model, pipeline version, chunking version, source file hash, and indexing timestamp. New generations are built independently and activated using compare-and-swap (CAS). Failed builds leave the active generation unchanged, while stale indexing jobs are recovered in the background.

---

## Retrieval Architecture

Retrieval is always performed against the currently active index generation, ensuring background reindexing never interrupts user queries.

SmartDocQ uses a Hybrid RAG pipeline that combines:
- **Semantic vector retrieval** (ChromaDB + `gemini-embedding-2`)
- **Version-isolated BM25 lexical retrieval** with in-memory caching
- **Reciprocal Rank Fusion (RRF)**
- **Table-aware ranking**
- **Contextual document embeddings** (Document, Section, Subsection, Page Ranges)

This approach improves both semantic understanding and exact-match retrieval for identifiers, spreadsheet data, and structured documents.

### Benchmarking

SmartDocQ includes separate empirical benchmark suites for retrieval quality, index decision path performance, and PDF extraction:

#### Retrieval Benchmark (BEIR SciFact Corpus, 300 Queries)

| Configuration | nDCG@5 | MRR@5 | Recall@5 | Retrieval Latency |
| :--- | :---: | :---: | :---: | :---: |
| **Hybrid Dense + BM25 + RRF (Baseline)** | **0.8294** | **0.8092** | **0.9146** | **149.09 ms** |
| RRF + BGE Reranker (`BAAI/bge-reranker-base`) | 0.7337 (-11.53%) | 0.7107 (-12.18%) | 0.8331 (-8.91%) | 15,373.12 ms (+15.24s) |

- **Candidate Pool Recall**: **0.9867** (relevant documents were already captured in top RRF candidates prior to reranking).
- **Decision**: Cross-encoder reranking decreased retrieval metrics while adding substantial latency; baseline Hybrid RRF is enabled by default.

#### Index-State Bloom Filter Benchmark (1,000 Absent IDs, 100 Indexed Documents)

| Metric | Result |
| :--- | :--- |
| **Observed Sample False-Positive Rate** | **0.00%** (0/1,000 false positives; exact 95% upper confidence bound `< 0.30%`) |
| **Rejection Latency** | **0.0052 ms** (Bloom ON) vs **0.9613 ms** (Bloom OFF) median lookup latency for absent documents |
| **P95 Tail Latency** | Up to **10.42x speedup** on negative lookups |

> [!TIP]
> Detailed benchmark methodology, configurations, and reports:
> - [Information Retrieval & Reranker Report](backend/benchmark/retrieval_benchmark.md)
> - [Index Bloom Filter Benchmark Report](backend/benchmark/bloom_benchmark.md)
> - [PDF Extractor Benchmark Overview](docs/benchmark/PDF-Extractor-Benchmark.md)

---

## Requirements

| Requirement | Version / Details |
| :--- | :--- |
| **Node.js** | Version `20.x` or higher |
| **Python** | Version `3.9` or higher |
| **MongoDB** | Local installation or MongoDB Atlas account |
| **AI Provider API Keys** | Gemini and Groq API credentials for LLM generation |
| **Git** | Version control |

---

## Local Setup Instructions

### 1. Clone Repository

```bash
git clone https://github.com/SmartDocQ/SmartDocQ.git
cd SmartDocQ
```

### 2. Backend Middleware Setup (Node API)

```bash
cd servers
npm install
npm start
```

<details>
<summary>Configure <code>servers/.env</code> variables</summary>

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret_key
FRONTEND_ORIGINS=http://localhost:3000
DNS_SERVERS=1.1.1.1,8.8.8.8
SERVICE_TOKEN=shared_strong_secret
FLASK_ASK_URL=http://localhost:5001/api/document/ask
FLASK_INDEX_URL=http://localhost:5001/api/index-from-atlas
MAX_UPLOAD_SIZE_MB=15
MAIL_USER=your_gmail_address            # required in development only
MAIL_PASS=your_gmail_app_password       # required in development only
BREVO_API_KEY=your_brevo_api_key        # required in production only
BREVO_SENDER_EMAIL=your_brevo_sender_email # required in production only
BREVO_SENDER_NAME=your_brevo_sender_name   # optional in production only
```

</details>

### 3. AI Service Setup (Flask)

> [!IMPORTANT]
> React communicates only with Node.js. The Flask service is intended for internal server-to-server communication and should not be called directly by browser clients.

```bash
cd ../backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

<details>
<summary>Configure <code>backend/.env</code> variables</summary>

```env
PORT=5001
FRONTEND_ORIGINS=http://localhost:3000
NODE_BASE_URL=http://localhost:5000
SERVICE_TOKEN=shared_strong_secret      # must be identical to SERVICE_TOKEN in servers/.env
GEMINI_API_KEY=your_google_ai_api_key
GROQ_API_KEY=your_groq_api_key
INDEX_BATCH_SIZE=64
MAX_UPLOAD_SIZE_MB=15

# Optional chunking configurations:
CHUNK_TARGET_TOKENS=512
CHUNK_SOFT_LIMIT=600
CHUNK_HARD_LIMIT=800
CHUNK_OVERLAP_TOKENS=80
IGNORE_REFERENCE_SECTIONS=True
```

</details>

### 4. Frontend Setup (React)

```bash
cd ../my-app
npm install
npm start
```

<details>
<summary>Configure <code>my-app/.env</code> variables</summary>

```env
REACT_APP_API_URL=http://localhost:5000
REACT_APP_GOOGLE_CLIENT_ID=your_google_oauth_client_id
```

</details>

---

## Running Tests

Run the Python test suite (Flask AI service):

```bash
cd backend
# Set SERVICE_TOKEN (PowerShell: $env:SERVICE_TOKEN="dev-token")
python -m pytest tests/ -v
```

Run the Node.js API test suite:

```bash
cd servers
npm test
```

---

## Observability & Monitoring

SmartDocQ includes built-in latency instrumentation for every retrieval request. Internal timings are logged server-side while remaining hidden from client responses.

| Retrieval Timings | Backend Metrics |
| :--- | :--- |
| Embedding latency | HTTP request latency histograms |
| Chroma retrieval latency | Node.js process metrics |
| BM25 latency | Session auto-upgrade counter |
| RRF fusion latency | CSRF refresh counter |
| LLM latency & provider/model selection | |
| Fallback activation, reason & total request latency | |

---

## Contributors

Thanks to all the contributors who have helped build SmartDocQ:

<!-- ALL-CONTRIBUTORS-LIST:START -->
<table>
	<tr>
		<td align="center">
			<a href="https://github.com/Dr-Venom29">
				<img src="https://github.com/Dr-Venom29.png" width="100px;" alt=""/>
				<br />
				<sub><b>Dr-Venom29</b></sub>
			</a>
		</td>
		<td align="center">
			<a href="https://github.com/ANIRUDH-7600">
				<img src="https://github.com/ANIRUDH-7600.png" width="100px;" alt=""/>
				<br />
				<sub><b>ANIRUDH-7600</b></sub>
			</a>
		</td>
		<td align="center">
			<a href="https://github.com/Sameeksha270905">
				<img src="https://github.com/Sameeksha270905.png" width="100px;" alt=""/>
				<br />
				<sub><b>Sameeksha270905</b></sub>
			</a>
		</td>
		<td align="center">
			<a href="https://github.com/ananya-1507">
				<img src="https://github.com/ananya-1507.png" width="100px;" alt=""/>
				<br />
				<sub><b>ananya-1507</b></sub>
			</a>
		</td>
		<td align="center">
			<a href="https://github.com/srithi-05">
				<img src="https://github.com/srithi-05.png" width="100px;" alt=""/>
				<br />
				<sub><b>srithi-05</b></sub>
			</a>
		</td>
	</tr>
</table>
<!-- ALL-CONTRIBUTORS-LIST:END -->
