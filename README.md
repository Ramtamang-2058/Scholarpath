<div align="center">
  <img src="frontend/public/favicon.svg" alt="Paperwise nib-folio logo" width="68" height="68" />
  <h1>Paperwise</h1>
  <p>
    <strong>A quiet, source-grounded AI studio for academic research — from Proposal to Thesis or Journal Manuscript.</strong>
  </p>
  <p>
    <code>React 19</code> · <code>FastAPI</code> · <code>Athena 5-Agent System</code> · <code>SPSS / Excel Data Lab</code> · <code>University .docx Export</code>
  </p>
</div>

<p align="center">
  <img src="docs/images/screen-study-home.png" alt="Paperwise Study Home — focused room-by-room workspace" width="100%" />
</p>

---

## Why Paperwise?

Most AI writing tools overwhelm researchers with sidebars, noisy widgets, and ungrounded hallucinated prose. **Paperwise** is built around one calm workspace at a time:

1. **Stage-Gated Progression** — Start in **Stage 1 · Proposal Studio**; once approved, promote seamlessly into **Stage 2 · Thesis / Research Paper / Journal Manuscript** while carrying your Problem Statement & Aim forward into `Introduction`.
2. **Zero-Shift Studio Chrome** — A single sticky top bar + `☰` overlay navigation drawer keeps every room steady with zero layout jumps (`54px` bar + `262px` overlay drawer).
3. **Line-Level Grounding** — Every uploaded `.pdf`, `.docx`, `.txt`, `.csv`, or `.xlsx` is indexed line-by-line (`[filename · L42]`) so **Athena** and your manuscript always trace back to real evidence.
4. **University Template Fidelity** — Upload your college or university `.docx` template to extract custom margins, fonts, and page dimensions directly into exported Word manuscripts.

---

## Product Tour

### 1. Concept & Mindmap Playground (`Yes` / `No` Source Links)
Generate an interactive Yes/No concept map directly from your topic and uploaded papers, filter supporting (`Yes`) vs. barrier/gap (`No`) connections, inspect node sources, or sketch rough ideas before moving into formal sections.

<p align="center">
  <img src="docs/images/screen-mindmap.png" alt="Concept & Mindmap Playground showing Yes/No links" width="100%" />
</p>

---

### 2. Focused Writing Room + **Athena Research AI**
Open one chapter at a time with **Discuss**, **AI Points**, and **AI Draft** modes, inline `+ Table`, `+ Figure`, `+ Equation` (MathML), `+ Cite`, live Print Preview, and section-by-section **Athena Humanize** checks that score cadence and catch robotic phrasing without altering citations.

<p align="center">
  <img src="docs/images/screen-write-studio.png" alt="Paperwise Write Studio with Athena Research AI and MathML editor" width="100%" />
</p>

---

### 3. Data & Analysis Lab (Zero-LLM-Token Local Stats + Scans)
Upload CSV/XLSX datasets, interview transcripts, or chart/method image scans. Clean empty rows, compute descriptive statistics and Pearson correlations locally at **0 LLM token cost**, evaluate Excel/SPSS formulas (`mean(Col)`, `sd(Col)`, `sum(Col)`, arithmetic), generate downloadable `.png` charts, and push compact findings directly to `Findings`.

<p align="center">
  <img src="docs/images/screen-data-lab.png" alt="Data & Analysis Lab showing descriptive stats and Pearson correlations" width="100%" />
</p>

---

### 4. Athena Multi-Agent Pipeline & Selective Context Bus
Instead of dumping your entire workspace into a single massive prompt, Paperwise routes specialized summaries through five lightweight agents (**Athena Router**, **Athena Ground**, **Athena Analyst**, **Athena Voice**, **Athena Verifier**) so **70–87% fewer tokens** are sent per run, then exports audit-checked `.docx` or `.md` manuscripts.

<p align="center">
  <img src="docs/images/screen-review-agents.png" alt="Athena Multi-Agent Selective Context Bus & Export" width="100%" />
</p>

---

### 5. Master Control Admin Console (Isolated Ports `5174` / `8001`)
Manage platform users, plans, global switches (`allow_registration`, `maintenance_mode`, AI mode), study stages, live activity logs, and operational **Action Items** on an isolated admin plane in the exact same editorial design language.

<p align="center">
  <img src="docs/images/screen-master-control.png" alt="Paperwise Master Control Console — telemetry, global switches, and action items" width="100%" />
</p>

---

## Architecture Highlights

| Specialist Agent | Responsibility | Context Shared |
| :--- | :--- | :--- |
| **Athena Router** | Picks the optimal model tier and active rooms per task | Current stage, target section, active room flags |
| **Athena Ground** | Retrieves exact line-cited quotes `[file · L#]` for the active topic | Top matched source excerpts only |
| **Athena Analyst** | Summarizes CSV/XLSX stats, correlations, and scanned figures | Compact statistical & qualitative digests (no raw tables) |
| **Athena Voice** | Applies human cadence checks & university template tone | Target paragraph + voice metrics |
| **Athena Verifier** | Checks ethics coverage, uncited references, and section hygiene | Audit diff + pass/attention flags |

Read the full specification in [docs/ARCHITECTURE_AND_WORKSPACES.md](docs/ARCHITECTURE_AND_WORKSPACES.md) and UI rules in [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md).

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite (`Newsreader`, `Instrument Sans`, `JetBrains Mono`, Paper / Ink / Slate / Auto themes, MathML formulas, Print Preview)
- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2, JWT Auth
- **Document & Data Engines**: `pypdf`, `python-docx`, `openpyxl`, `Pillow` (line-level source indexing, chart PNG generation, template-driven `.docx` & `.md` export)
- **Database**: SQLite (dev default: `scholarpath.db`) or PostgreSQL
- **AI**: OpenAI-compatible provider abstraction (`OPENAI_*`) with deterministic line-grounded fallback

---

## Local Quickstart

### 1. Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e .[dev]
cp .env.example .env
uvicorn app.main:app --reload
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open **http://127.0.0.1:5173** (proxies `/api` requests to FastAPI on `http://127.0.0.1:8000`).

### 3. Master Control Admin Console (Dedicated Ports · Local Dev Access)
Paperwise isolates system administration, user/plan governance, global switches, and action-item tracking on dedicated ports:

```bash
# 1. Start Admin Backend (serves API + built UI on port 8001)
cd backend && .venv/bin/uvicorn app.admin_main:app --host 127.0.0.1 --port 8001

# 2. Optional: Start Vite Admin Dev Server with HMR (port 5174)
cd frontend && npm run dev:admin
```

**How to access & sign in (local development defaults):**
- **Admin UI URLs**: `http://127.0.0.1:8001/admin` (direct backend-served UI) or `http://127.0.0.1:5174/admin` (Vite dev server)
- **Default Admin Email**: `admin@paperwise.dev`
- **Default Admin Password**: `paperwise-admin-dev`
- **Default Master Key**: `pw-master-dev` (sign in via the **Master Key** tab without typing an email, or click **Fill dev login** on the sign-in card)

> **Before deploying live:** override `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_MASTER_KEY`, and `SECRET_KEY` in `backend/.env` and restrict ports `8001` / `5174` behind VPN or SSH tunneling.

### 4. Tests & Quality Checks
```bash
# Backend test suite (Researcher API + Admin Control port isolation)
cd backend && .venv/bin/pytest -v

# Frontend lint & production builds (Researcher + Admin)
cd frontend && npm run lint && npm run build && npm run build:admin
```

---

## Documentation Index

- [docs/MASTER_CONTROL_ADMIN.md](docs/MASTER_CONTROL_ADMIN.md) — Isolated Admin plane (`:8001` / `:5174`), default dev access, global switches, and action items
- [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md) — Zero-shift layout rules, canvas widths, typography, and surface system
- [docs/ARCHITECTURE_AND_WORKSPACES.md](docs/ARCHITECTURE_AND_WORKSPACES.md) — Multi-workspace Selective Context Bus & Athena 5-agent design
- [docs/PROGRESS.md](docs/PROGRESS.md) — Milestone progress summary
- [docs/ENV.md](docs/ENV.md) — Environment configuration notes
- [paperwise-roadmap/](paperwise-roadmap/) — Master plan, backlog, and subtask checklists
