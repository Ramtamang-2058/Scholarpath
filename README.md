# Scholarpath

A minimal, AI-guided workspace for writing research papers, theses, and manuscripts.

## Status
Active product build (MVP foundation). See `docs/PROGRESS.md`.

## Stack
- **Frontend**: React + TypeScript + Vite
- **Backend**: Python + FastAPI + SQLAlchemy + JWT auth
- **DB**: SQLite dev / Postgres-ready
- **AI**: provider abstraction (`OPENAI_*`) with offline fallback guidance

## Local development

### Backend
```bash
cd backend
python3 -m venv .venv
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

Frontend: http://localhost:5173 (proxies `/api` to backend).

## Docs
- `PRODUCT.md` - product blueprint
- `docs/PROGRESS.md` - milestone/status tracking
- `docs/ENV.md` - environment guidelines
