# Paperwise — Implementation Progress

See [paperwise-roadmap/PROGRESS.md](../paperwise-roadmap/PROGRESS.md) and [paperwise-roadmap/SUBTASKS.md](../paperwise-roadmap/SUBTASKS.md) for the complete live tracker.

## Milestones

### M0 — Foundation / Repo
- [x] Product blueprint (`PRODUCT.md`)
- [x] Roadmap folder (`paperwise-roadmap/PLAN.md`, `PROGRESS.md`, `SUBTASKS.md`)
- [x] Env guidelines (`docs/ENV.md`, `.env.example`)
- [x] Backend FastAPI + Frontend React TS scaffold

### M1 — Backend Core & Parsing
- [x] DB models (`User`, `Project`, `Section`, `SectionState`, `Version`, `SourceFile`, `Figure`, `Reference`, `ScreeningItem`) + SQLite auto-migration
- [x] Real PDF/DOCX/TXT/MD/CSV line-level extraction (`app/services/parser.py`)
- [x] File upload, Trash/Restore/Delete Forever, and Source Lines endpoint
- [x] Version snapshots (60 cap pruning oldest auto-save) + safe Restore
- [x] Grounded AI endpoints (`Discuss`, `AI points`, `AI draft`, `Ask`, `Keywords`, `Title screening`, `Paper analysis`, `Audit`)
- [x] Template-driven Word (`.docx`) and Markdown (`.md`) export (`app/services/exporter.py`)

### M2 — Frontend Product UI
- [x] Editorial themes (`Paper`, `Ink`, `Slate`, `Auto`) & master template typography variables
- [x] Project setup wizard + `Load sample qualitative thesis`
- [x] Overview & 10-step Research Plan + Find & Screen Papers workspace
- [x] Split Write workspace (`Discuss` / `AI points` / `AI draft` + editor + Print Preview + MathML)
- [x] Slide-over Source Line Drawer (`Escape` to close)
- [x] Files tree + Trash, History word-level LCS diff + Restore, Contents TOC, References + BibTeX, Figures/Tables/Equations, Review & Check, Template live page preview, Settings

### M3 — Verification & Live Runtime
- [x] Automated API workflow tests (`backend/tests/test_api_workflow.py`) + `pytest` passing
- [x] Frontend `oxlint` and `tsc -b && vite build` passing
- [x] Live backend (`127.0.0.1:8000`) and frontend (`127.0.0.1:5173`) running and verified
