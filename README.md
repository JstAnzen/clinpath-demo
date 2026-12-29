# ClinPath — Cardiology Clinical Reasoning Simulator

A fictional Cardiology OSCE history-taking and clinical reasoning simulator powered by Node.js, Express, and a switchable multi-AI backend (Cloud Gemini API, any Local Ollama model, or any OpenAI-compatible device/cloud server), installable as both a website and an Android Progressive Web App (PWA).

## Quick start (local)

1. Install **Node.js 20+** if it is not already installed.
2. Open PowerShell in the `clinpath-demo` folder and install dependencies:
   ```powershell
   npm install
   ```
3. Configure **either** a free Cloud Gemini key or Local Ollama:
   * **Option A — Cloud Gemini API (fastest, no local GPU required):** Copy `.env.example` to `.env` and add your free `GEMINI_API_KEY` from Google AI Studio (`https://aistudio.google.com/apikey`).
   * **Option B — Local Ollama (MedGemma or any installed model):** Start Ollama (`http://localhost:11434`) with any model (`medgemma:latest`, `gemma`, `llama3.2`, `qwen2.5`, etc.).
4. Start the server:
   ```powershell
   node server.js
   ```
5. Open `http://localhost:3000`. Click the **AI status badge** in the top-right corner at any time to switch between Cloud Gemini, Personal Gemini Key, Local Ollama (any installed model), or an OpenAI-compatible endpoint (LM Studio, Termux `llama.cpp`, Groq, OpenRouter).

## Deploy free & permanent (Website + Android App)

### 1. Deploy on Render (Free Web Service)
1. Push this repository to GitHub.
2. On [Render](https://render.com), click **New → Blueprint** (uses `render.yaml`) or **New → Web Service** linked to your repo (`npm install` / `node server.js`).
3. Set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-4-hydrogen` in Render's **Environment Variables** tab.
4. Deploy to receive a permanent `https://` link.

### 2. Install as an Android App
* **Direct PWA install:** Open your live Render URL in Chrome on Android and tap **Install App** in the top bar (or Chrome menu **⋮ → Add to Home screen → Install**).
* **Standalone `.apk` package:** Paste your live `https://` URL into [PWABuilder](https://www.pwabuilder.com) → **Package for Stores → Android** to download a signed Android APK wrapper.

### 3. Optional Docker self-hosting (with Ollama/MedGemma)
```sh
docker compose up --build -d
docker compose logs model clinpath
curl --fail http://127.0.0.1:3000/api/status
```

## Key capabilities

* **26 Cardiology cases (52 A/B patient variants):** Parsed and cached from `cardiology_case_dataset_2026-11-08.xlsx` and `cardiology-case-details.json`, keeping answer keys strictly server-side. Repeat encounters automatically rotate A/B patient variants.
* **Multi-AI engine switcher:** Supports Cloud Gemini (via server `.env`), Personal Gemini API key (browser-only), any local Ollama model via `/api/tags` auto-discovery, and any OpenAI-compatible `/v1` endpoint (with SSRF protection blocking cloud metadata IPs).
* **Lightweight BM25 Cardiology RAG retrieval:**
  * *Per interview turn:* Scores only the active patient's own non-diagnostic history fields to surface relevant fact candidates without ever exposing exam results or diagnoses.
  * *During OSCE grading:* Retrieves the active case's clinical guideline anchor plus distinguishing findings from competing Cardiology lookalike cases across the 26-case corpus.
* **Differential revision tracking & premature-conclusion grading:** Learners can log iterative differential revisions (`+ Log revision`) during the interview, and the OSCE examiner explicitly checks for premature closure and hypothesis refinement on a 0–4 evidence-cited rubric.
* **Curated demo filter (optional):** Set `DEMO_CASE_LIMIT=6` (prioritizing dated cases balanced across Beginner/Intermediate/Advanced) or `DEMO_CASE_IDS=CARD-001,CARD-003,CARD-022` for live demonstrations while keeping all 26 cases intact.
* **Safety & session guardrails:** Real-world emergency redirect, medical-vocabulary-safe gibberish and off-topic guards, serial troponin ordering enforcement, 30-turn / 30-minute session caps, and automatic 2-hour session memory pruning.

## Testing & linting

```powershell
node --test
npm.cmd run lint
```

The automated test suite verifies all 26 cases, A/B variant rotation, investigation gating, safety/regex guards, diagnosis-leak filtering, differential revisions, premature-conclusion prompts, curated demo filters, BM25 RAG retrieval, multi-AI providers (Ollama, Gemini, OpenAI-compatible), and PWA manifest/service worker routes.

## Educational disclaimer

This is an educational simulator for fictional synthetic cases—not a medical device or a tool for diagnosing or treating real patients. All cases display their actual draft review status and require educator review before formal clinical teaching. Do not enter real patient information.
