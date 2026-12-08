# Paperwise

A quiet, source-grounded AI-guided workspace for professional researchers writing theses, research papers, and journal manuscripts.

## Status
Live full-stack application. See [paperwise-roadmap/PLAN.md](paperwise-roadmap/PLAN.md), [paperwise-roadmap/PROGRESS.md](paperwise-roadmap/PROGRESS.md), and [paperwise-roadmap/SUBTASKS.md](paperwise-roadmap/SUBTASKS.md).

## Stack
- **Frontend**: React 19 + TypeScript + Vite (`Newsreader` & `Instrument Sans`, Paper/Ink/Slate/Auto themes, MathML formulas, Print Preview)
- **Backend**: Python 3.12 + FastAPI + SQLAlchemy 2 + JWT auth
- **Parsing & Export**: `pypdf` + `python-docx` (line-level source indexing + template-driven `.docx` & `.md` export)
- **DB**: SQLite dev (`scholarpath.db`) / Postgres-ready
- **AI**: OpenAI-compatible provider abstraction (`OPENAI_*`) with line-grounded deterministic fallback

## Local development

### Backend
```bash
cd backend
source .venv/bin/activate
pip install -e .[dev]
cp .env.example .env
uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend: http://127.0.0.1:5173 (proxies `/api` to backend on `127.0.0.1:8000`).

## Docs
- `docs/ARCHITECTURE_AND_WORKSPACES.md` - Multi-workspace selective context bus, multi-agent pipeline & token optimization plan
- `paperwise-roadmap/` - Plan, live progress tracker, and subtask checklist
- `PRODUCT.md` - Product blueprint
- `docs/PROGRESS.md` - Milestone status summary
- `docs/ENV.md` - Environment guidelines
