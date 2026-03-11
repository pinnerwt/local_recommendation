# This Is All You Need

An AI-powered Chrome extension that learns your browsing patterns and surfaces relevant content using a fully local RAG (Retrieval-Augmented Generation) system. All embeddings, vector search, tone analysis, and recommendations run in-browser — no external vector databases or cloud ML services required.

## How the Local RAG System Works

### Overview

The recommendation engine follows a classic RAG pattern adapted for the browser:

1. **Observe** — Track engagement signals (dwell time, scroll depth, clicks) as users browse
2. **Embed** — Convert page content into 384-dimensional vectors using a local transformer model
3. **Store** — Persist vectors in IndexedDB with EMA-weighted relevance scores
4. **Retrieve** — On demand, find the most relevant topics via cosine similarity search
5. **Generate** — Feed retrieved context into an LLM to power features like predictive pre-loading, auto-replies, and content filtering

### Embedding Pipeline

Text embeddings are generated entirely in-browser using **`all-MiniLM-L6-v2`** via Transformers.js, running inside an offscreen document web worker to avoid blocking the UI.

```
Page HTML
  → Turndown (HTML → Markdown, strips nav/scripts/ads)
  → Paragraph Splitter (max 15 paragraphs, 50-1500 chars each)
  → Token Truncator (4000 token limit)
  → all-MiniLM-L6-v2 (384-dim L2-normalized vector)
  → IndexedDB vector store
```

### Vector Store

The vector store (`src/infra/vector-store/vector-store.ts`) is a lightweight in-browser implementation:

- **Deduplication** — New entries with ≥0.95 cosine similarity to an existing entry are merged rather than duplicated
- **EMA weighting** — Entry weights blend over time using exponential moving averages. Opposing signals (positive→negative) change fast (α=0.13); reinforcing signals change slowly (α=0.048)
- **Search** — Top-K retrieval (default K=3) scored by `similarity × weight`

### Recommendation Pipeline

The pipeline (`src/infra/recommendation/pipeline.ts`) runs in three stages with checkpoint recovery — if it fails mid-way, it resumes from the last completed stage:

| Stage | What it does |
|-------|-------------|
| **1. Candidate Generation** | Pulls 100-500 candidates from recent history, in-network links, and trending content. Filters for positive engagement (≥30s dwell, ≥50% scroll). |
| **2. Scoring** | Each candidate gets a composite score: 40% relevance (vector similarity) + 20% recency (24h exponential decay) + 20% engagement prediction + 20% tone match. |
| **3. Filtering & Ranking** | Applies diversity penalties (0.5 decay per duplicate topic) and an exploit/explore split (70% known interests, 30% novel content). |

### Tone Analysis (Local)

Tone classification runs locally using a quantized **`roberta-base-go_emotions`** model (~125MB, INT8) in an offscreen web worker. It produces 28 emotion scores which feed three derived metrics:

- **Formality** — Heylighen F-score (noun/adjective/preposition ratio) + slang detection
- **Sentiment** — VAD-weighted valence (0–1)
- **Verbosity** — Coleman-Liau readability + type-token ratio

These numeric profiles drive LLM prompt directives so auto-generated replies match the user's writing style.

## Features

| Feature | Description |
|---------|-------------|
| **Predictive Pre-load** | "Up Next" bubble predicting your next page based on current content |
| **Web Summaries** | Auto-summarizes search results into a cited "Live Thread" |
| **Auto-Interactions** | Ghost-writes replies matching your tone (GitHub, LinkedIn) |
| **Content Filter** | Dims low-value content, highlights relevant content based on your interests |
| **Discovery Feed** | New tab page with AI-curated micro-insights (70/30 exploit/explore) |
| **Temporal Routines** | Learns time-based patterns and prepares workspaces before your routine |
| **Intent Labeling** | Color-codes links by relevance to your goals using vector similarity |
| **Browser Agent** | Sidepanel chat for multi-step browsing tasks |

## Running Locally

### Prerequisites

- Node.js (v18+)
- Chrome browser

### Install & Dev

```bash
npm install

# Start dev mode with hot reload
npm run dev
```

Then load the extension in Chrome:

1. Go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `.wxt/chrome-dev/` directory

### Configure LLM

Open the extension's **Settings** page and set:

- **API URL** — Any OpenAI-compatible endpoint (e.g. `http://localhost:1234/v1` for LM Studio, or `https://api.openai.com/v1`)
- **API Key** — Your key for the endpoint
- **Model** — The model ID to use

The extension calls `/chat/completions` on whatever endpoint you provide. Local inference servers like LM Studio, Ollama (with OpenAI compatibility), and text-generation-webui all work.

### Run Tests

```bash
npm test
```

Uses the Bun test runner with `fake-indexeddb` for storage tests and `linkedom` for DOM tests.

### Production Build

```bash
# Build optimized bundle
npm run build

# Package as ZIP for Chrome Web Store
npm run zip
```

The production bundle lands in `.wxt/chrome-prod/`. The ZIP is named `web-algorithm-extension.zip`.

### Backend (Optional)

The Python backend handles subscriptions and cloud sync. It is not required for local development.

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Requires environment variables: `DB_PATH`, `STRIPE_KEY`, `STRIPE_WEBHOOK_SECRET`, `JWT_SECRET`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Extension framework | WXT (Manifest V3) |
| UI | React 19 |
| Language | TypeScript (strict) |
| Local storage | IndexedDB (via `idb`) |
| Embeddings | `all-MiniLM-L6-v2` (Transformers.js, 384-dim) |
| Emotion model | `roberta-base-go_emotions` (INT8 quantized) |
| LLM | Any OpenAI-compatible API |
| Content extraction | Turndown (HTML→Markdown) |
| POS tagging | wink-pos-tagger |
| Token counting | gpt-tokenizer |
| Testing | Bun test runner |
| Backend | FastAPI + SQLite |

## Project Structure

```
src/
├── entrypoints/          # Chrome extension entry points
│   ├── background/       # Service worker (message routing, LLM calls)
│   ├── content/          # Content script (injected into pages)
│   ├── sidepanel/        # Side panel UI (browser agent chat)
│   ├── offscreen/        # Offscreen doc (embeddings, tone model workers)
│   ├── newtab/           # New tab page (discovery feed)
│   ├── settings/         # Options page (LLM config, feature toggles)
│   └── debug-panel/      # Debug/diagnostics panel
├── features/             # 8 feature modules (self-contained)
│   ├── predictive-preload/
│   ├── web-summaries/
│   ├── auto-interactions/
│   ├── content-filter/
│   ├── discovery-feed/
│   ├── temporal-routines/
│   ├── intent-labeling/
│   └── browser-agent/
└── infra/                # Shared infrastructure
    ├── embedding/        # Local embedding pipeline (all-MiniLM-L6-v2)
    ├── vector-store/     # In-browser vector store (cosine similarity search)
    ├── recommendation/   # 3-stage recommendation pipeline
    ├── memory/           # IndexedDB schema & lifecycle
    ├── engagement/       # User signal tracking
    ├── extraction/       # HTML → clean text extraction
    ├── tone/             # Local tone analysis (formality, sentiment, verbosity)
    ├── llm/              # OpenAI-compatible LLM client
    └── storage/          # chrome.storage helpers
```
