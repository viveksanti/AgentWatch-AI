# AgentWatch

**A production-grade AI operations platform** — create agents, run them on real tasks, and monitor every execution with built-in observability.

🔗 **[Live demo](https://agentwatch-ai.vercel.app)** &nbsp;·&nbsp; **[View on GitHub](https://github.com/viveksanti/AgentWatch-AI)**

> Built with Next.js · NestJS · PostgreSQL · OpenAI · Docker · Deployed free on Vercel + Render + Neon

---

## What it does

AgentWatch is a full-stack AI agent dashboard. You configure agents with custom roles, system prompts, and tools, run them on text tasks or uploaded documents (PDF, DOCX, TXT), and monitor every execution with full observability — **whether the answer was actually good**, which tools the agent called, latency, input/output tokens, and real cost.

**Five pre-built agents are ready to use out of the box:**
- 🧑‍💼 **Resume Recruiter** — evaluates candidates against job descriptions
- 🔎 **Research Scout** — produces decision-ready research briefs
- ✍️ **Content Studio** — drafts product copy and campaigns
- 🛠️ **Code Reviewer** — reviews implementations for correctness and security
- 💬 **Support Copilot** — drafts empathetic customer support responses

Visitors can also **build their own agent** from a template (email drafter, meeting summarizer, SEO analyst, contract reviewer, sales coach, or fully custom), run a task, and see the result immediately — no account or API key required.

---

## Architecture

```
┌──────────────────┐     HTTPS      ┌──────────────────┐     SQL      ┌──────────────┐
│  Next.js 16      │ ────────────▶  │  NestJS 11       │ ──────────▶  │  PostgreSQL  │
│  React 19        │                │  REST API        │              │  Neon (free) │
│  TypeScript      │                │  Throttler       │              └──────────────┘
│  Tailwind CSS    │                │  Scheduler       │
│  Vercel (free)   │                │  Render (free)   │     AI       ┌──────────────┐
└──────────────────┘                └──────────────────┘ ──────────▶  │  OpenAI API  │
                                                                       │  Gemini API  │
                                                                       └──────────────┘
```

---

## Engineering highlights

| Feature | Detail |
|---|---|
| **Dual AI provider** | OpenAI first, automatic Gemini fallback. Each run records the provider and model that *actually* answered |
| **Tool-using agents** | Agents can call tools (safe calculator, current date/time, text statistics) in a bounded loop (max 5 rounds) on both OpenAI and Gemini. Every call is traced with input, output, and latency |
| **Quality grading** | A reply coming back ≠ a correct answer. Each run is graded PASS / needs review / FAIL, separately from completion status: rule checks (empty, refusal, safety block, truncation, tool failure, expected keywords) plus an LLM judge (1–5) in live mode |
| **Cost accounting** | Input and output tokens priced per model, judge usage included. Overridable via `MODEL_PRICING_JSON`. Live spend and projected cost of simulated runs are reported separately |
| **Simulation mode** | Works with no API keys — sample answers, tools still really executed. Every such run is flagged `simulated` in the data and the UI |
| **Live-run budget** | Caps live (paid) runs per 24h (`LIVE_DAILY_RUN_LIMIT`, default 200); beyond it runs are simulated and labelled as such |
| **Tests** | 84 unit tests: tool loop on both providers, fallback, pricing, grading, budget cap, calculator parser, demo protection — providers mocked, no keys or DB needed |
| **Demo protection** | Seeded agents marked `demo=true` in DB; server blocks delete/pause on them server-side |
| **Rate limiting** | NestJS Throttler — 20 req/min per IP, applied globally; read-only endpoints exempt |
| **Auto-prune** | `@Cron` job deletes executions older than 7 days nightly — no manual maintenance |
| **Keep-alive ping** | Frontend pings `/api/ping` every 14 min — prevents Render free tier spin-down |
| **Document AI** | PDF, DOCX, TXT extraction via `pdf-parse` + `mammoth`; prompt-injected securely |
| **Observability** | Quality pass rate, completion rate, live spend, latency/token trends, per-agent runs/tokens/cost; 15s live refresh |
| **One-command local** | `docker compose up --build` — Postgres + backend + frontend, DB seeded automatically |

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Backend | NestJS 11, TypeScript, `@nestjs/throttler`, `@nestjs/schedule` |
| Database | PostgreSQL 16, Prisma ORM |
| AI | OpenAI SDK, Gemini REST API |
| Infra (local) | Docker Compose |
| Infra (production) | Vercel (frontend) · Render (backend) · Neon (database) — all free |

---

## Project structure

```
agentwatch-ai/
├── docker-compose.yml        # one-command local stack
├── render.yaml               # Render Infrastructure-as-Code (backend + DB)
├── frontend/                 # Next.js dashboard
│   ├── app/                  # pages: overview, agents, executions, observability, about
│   ├── components/           # app shell (keep-alive ping), icons, shared UI
│   ├── lib/                  # API client, TypeScript types
│   └── vercel.json           # Vercel deploy config
└── backend/                  # NestJS API
    ├── src/
    │   ├── agents/           # CRUD + demo protection + 50-agent cap
    │   ├── executions/       # run, run-document, test, live-run budget, nightly prune
    │   ├── evaluation/       # quality grading: rule checks + LLM judge
    │   ├── observer/         # overview + per-agent breakdown endpoint
    │   ├── ai/               # OpenAI + Gemini tool loop, fallback, simulation, pricing, tools
    │   └── app.controller.ts # health check + /api/ping keep-alive
    ├── prisma/
    │   ├── schema.prisma     # Agent (demo flag) + Execution models
    │   ├── migrations/       # versioned SQL migrations
    │   └── seed.ts           # 5 demo agents seeded with demo=true
    └── railway.json          # Railway deploy config (alternative)
```

---

## 🚀 Run locally (Docker — recommended)

```bash
git clone https://github.com/viveksanti/AgentWatch-AI
cd agentwatch-ai
docker compose up --build
```

Open **http://localhost:3000**. Database is created and seeded automatically.

### Enable live AI (optional)

Edit `docker-compose.yml`, uncomment and fill:

```yaml
# OPENAI_API_KEY: "sk-..."
# GEMINI_API_KEY: "..."
# AI_SIMULATION: "false"
```

Then `docker compose up --build`.

---

## ☁️ Deploy to production — free forever

**Stack: Vercel (frontend) + Render (backend) + Neon (database)**

No credit card required. No expiry.

### Step 1 — Database on Neon (2 min)

1. Sign up at [neon.tech](https://neon.tech) — free, no card
2. Create a new project → copy the **Connection string** (starts with `postgresql://...`)
3. Keep this tab open — you'll need the string in Step 2

### Step 2 — Backend on Render (5 min)

1. Sign up at [render.com](https://render.com) — free, no card
2. New → **Blueprint** → connect your GitHub repo
3. Render reads `render.yaml` automatically and creates the web service
4. In the Render dashboard, set these environment variables on the `agentwatch-backend` service:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Paste the Neon connection string from Step 1 |
   | `AI_SIMULATION` | `true` *(or `false` + API keys for live AI)* |
   | `FRONTEND_URL` | Leave blank for now — fill in after Step 3 |

5. Click **Deploy** — Render runs migrations, seeds demo agents, and starts the API
6. Copy your Render service URL (e.g. `https://agentwatch-backend.onrender.com`)

> **Cold start note:** Render's free tier spins down after 15 minutes of inactivity. The app automatically pings `/api/ping` every 14 minutes to prevent this while anyone has the tab open.

### Step 3 — Frontend on Vercel (3 min)

1. Sign up at [vercel.com](https://vercel.com) — free, no card
2. New Project → Import your GitHub repo
3. Set **Root Directory** to `frontend`
4. Add environment variable:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | Your Render URL + `/api` e.g. `https://agentwatch-backend.onrender.com/api` |

5. Deploy — Vercel builds and publishes to a `*.vercel.app` URL

### Step 4 — Wire CORS (1 min)

Go back to Render → `agentwatch-backend` → Environment → set:

| Variable | Value |
|---|---|
| `FRONTEND_URL` | Your Vercel URL e.g. `https://agentwatch-ai.vercel.app` |

Redeploy the backend. Done — your app is live.

---

### Live AI mode (recommended for the public demo)

Set `OPENAI_API_KEY` and/or `GEMINI_API_KEY` as environment variables on the Render service and change `AI_SIMULATION` to `false`. OpenAI is tried first; Gemini is used as automatic fallback. A Gemini key from [Google AI Studio](https://aistudio.google.com/apikey) is the cheapest way to get real answers.

- Live runs are graded by an LLM judge (an extra small call per run; turn off with `AI_JUDGE=false`).
- `LIVE_DAILY_RUN_LIMIT` (default `200`) caps paid runs per 24 hours; after that, runs are simulated and labelled as such.
- Make sure whichever key is tried first has credit: a provider that errors costs a round-trip before the fallback kicks in.

### How a run is judged

| Field | Meaning |
|---|---|
| `status` | `SUCCESS` = the provider returned a response · `FAILED` = the call errored |
| `quality` | `PASS` · `WARN` (needs review) · `FAIL` — was the answer usable. `UNSCORED` for runs recorded before grading existed |
| `score` | 0–100: judge score × 20 in live mode, otherwise share of rule checks passed |
| `evaluation` | Each check with its detail, the judge's score and reason, and notes |

The judge is a model and can be wrong (it is a signal, not ground truth) — the tool trace and check details are there so you can verify.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `OPENAI_API_KEY` | Live mode | OpenAI API key |
| `OPENAI_BASE_URL` | No | Custom OpenAI-compatible endpoint |
| `GEMINI_API_KEY` | No | Gemini fallback key |
| `GEMINI_MODEL` | No | Gemini model — defaults to `gemini-2.5-flash` |
| `AI_PROVIDER_TIMEOUT_MS` | No | Per-provider timeout — defaults to 30s |
| `AI_SIMULATION` | No | `true` forces simulated responses |
| `AI_JUDGE` | No | `false` disables the LLM judge (rule checks still run) |
| `AI_JUDGE_MODEL` | No | OpenAI model used for grading — defaults to `gpt-4.1-mini` (Gemini fallback uses `GEMINI_MODEL`) |
| `LIVE_DAILY_RUN_LIMIT` | No | Max live runs per 24h before falling back to simulation — defaults to `200`; `0` = unlimited |
| `MODEL_PRICING_JSON` | No | Override/add model prices (USD per 1M tokens), e.g. `{"my-model":{"input":0.5,"output":1.5}}` |
| `FRONTEND_URL` | No | Comma-separated CORS origins |
| `PORT` | No | Backend port — defaults to 3001 |
| `NEXT_PUBLIC_API_URL` | No | Frontend API base URL — defaults to `http://localhost:3001/api` |

---

## Available scripts

| Area | Command | Purpose |
|---|---|---|
| Frontend | `npm run dev` | Development server |
| Frontend | `npm run build` | Production build |
| Backend | `npm run start:dev` | API in watch mode |
| Backend | `npm run build` | Compile TypeScript |
| Backend | `npm test` | Unit tests (84, no DB or API keys needed) |
| Backend | `npm run db:setup` | Migrate + generate + seed |

---

## License

No license added yet.
