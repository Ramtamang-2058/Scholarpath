# Paperwise — Live Progress Tracker

**Last Updated:** 2026-12-04  
**Overall Status:** Complete — All milestones finished and live servers verified

## Milestone Summary

| Milestone | Description | Status | Completion |
|---|---|---|---|
| M1 | Planning & tracking folder (`paperwise-roadmap/`) | Done | 100% |
| M2 | Backend schema, auto-migration & PDF/DOCX/TXT line parser | Done | 100% |
| M3 | Grounded AI engine, research tools, audit & DOCX/MD export | Done | 100% |
| M4 | Full Paperwise professional researcher frontend | Done | 100% |
| M5 | Automated tests, typecheck/lint/build & live runtime verification | Done | 100% |

## Verification Summary
- Backend `pytest -v`: **2 passed** (`test_health.py` + `test_api_workflow.py` covering seed-demo, discuss/brief, grounded AI points, file upload/lines/trash/restore, boolean keywords, title screening, BibTeX import, safe version restore, manuscript audit, Markdown & DOCX export).
- Backend `ruff check --select F,I app tests`: **All checks passed**.
- Frontend `npm run lint` (`oxlint`) & `npm run build` (`tsc -b && vite build`): **Built cleanly** (`dist/` generated in 277ms).
- Live services running:
  - Backend API: `http://127.0.0.1:8000` (`/api/health` returns `{"ok":true,"service":"paperwise","env":"dev"}`)
  - Frontend App: `http://127.0.0.1:5173` (HTTP 200, proxying `/api` to `:8000`)

## Activity Log
- **16:52** — Audited existing `RDS` repo and installed `pypdf` and `python-docx`.
- **16:53** — Created `paperwise-roadmap/` with `PLAN.md`, `PROGRESS.md`, and `SUBTASKS.md`.
- **16:56** — Completed M2: extended `entities.py`, added SQLite safe migration in `session.py`, built `parser.py` for PDF/DOCX/TXT/MD/CSV line extraction.
- **16:58** — Completed M3: implemented grounded AI service (`Discuss`, `Points`, `Draft`, `Ask`, `Keywords`, `Screening`, `Paper Analysis`, `Audit`), `exporter.py` (DOCX + Markdown), and all REST endpoints.
- **17:02** — Completed M4: built full Paperwise editorial design system, `docEngine.ts`, `AuthPage`, `ProjectsPage`, `WorkspacePage`, and all 12 researcher views/components.
- **17:04** — Completed M5: verified tests, build, and launched live backend + frontend servers.
