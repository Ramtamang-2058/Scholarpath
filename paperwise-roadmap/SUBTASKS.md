# Paperwise — Subtasks Checklist

Legend: `[ ]` Pending · `[~]` In Progress · `[x]` Done

## M1 — Plan & Track Folder
- [x] Create `paperwise-roadmap/` folder inside `/home/ram/Documents/projects/RDS`
- [x] Write `PLAN.md` (architecture, scope, design tokens, milestones)
- [x] Write `PROGRESS.md` (live milestone table & activity log)
- [x] Write `SUBTASKS.md` (granular engineering checklist)

## M2 — Backend Schema, Parsing & File Lifecycle
- [x] Update `backend/pyproject.toml` with `pypdf` and `python-docx`
- [x] Extend `backend/app/models/entities.py` (`Project` topic/plan/themes, `SourceFile` status/lines/analysis, `SectionState` discuss/brief/done, `Reference`, `ScreeningItem`, `Figure` ref_key)
- [x] Add safe SQLite schema migration helper in `backend/app/db/session.py` so existing `scholarpath.db` upgrades cleanly
- [x] Create `backend/app/services/parser.py` for line-by-line extraction (`.pdf`, `.docx`, `.txt`, `.md`, `.csv`)
- [x] Add file Trash / Restore / Permanent Delete / Source Lines endpoints in `backend/app/api/projects.py`

## M3 — Grounded AI, Research Workflow, Export & Audit
- [x] Upgrade `backend/app/services/ai.py`: Discuss engine, line-grounded Points & Draft Reference, Confused Q&A, 10-step Plan builder, Boolean Keyword sets, Title Screener, Paper Stance & Consensus analyzer, Manuscript Audit
- [x] Create `backend/app/services/exporter.py` for template-driven `.docx` and resolved `.md` export
- [x] Create `backend/app/schemas/project.py` schemas for all new endpoints
- [x] Add endpoints for References (+ BibTeX import), Screening, Paper Analysis, Discuss/Brief, Project Plan/Template update, Audit, DOCX export, and Demo Seed (`POST /api/projects/seed-demo`)
- [x] Add Version cap (60, pruning oldest auto-save) and safe Restore endpoint (`POST /api/projects/{id}/versions/{vid}/restore`)

## M4 — Professional Researcher Frontend
- [x] Update `frontend/index.html` (Paperwise title + `Newsreader` & `Instrument Sans` fonts)
- [x] Build `frontend/src/styles/app.css` with Paper, Ink, Slate, Auto themes, template CSS variables, responsive `<820px` rules, diffs, MathML, drawer, toast
- [x] Create `frontend/src/lib/docEngine.ts` (MathML `renderMathML()`, heading outline & page estimator, figure/table/equation numbering, citation formatter, word-level LCS diff, section taxonomy by `doc_type` & `method`)
- [x] Update `frontend/src/lib/types.ts` and `frontend/src/api/client.ts`
- [x] Upgrade `AuthPage.tsx` (Paperwise editorial auth)
- [x] Upgrade `ProjectsPage.tsx` (Start a Project wizard + Load Sample Qualitative Thesis + project cards)
- [x] Build modular workspace components under `frontend/src/components/`:
  - [x] `OverviewPlanView.tsx` (10-step plan & progress dashboard)
  - [x] `ResearchView.tsx` (Keyword sets, filters, Title Screener, Paper Stance & Consensus)
  - [x] `WriteView.tsx` (Themes + Read all, Sticky AI Panel: Discuss / AI points / AI draft, Editor + Insert bar, Print Preview)
  - [x] `SourceDrawer.tsx` (Slide-over numbered lines with highlighted claim line)
  - [x] `FilesView.tsx` (Section tree, upload, Trash/Restore/Confirm Delete Forever)
  - [x] `HistoryView.tsx` (Snapshots, named save, word-level diff, safe restore)
  - [x] `ContentsView.tsx` (Dynamic TOC levels 1–4, jump-to-section, List of Figures/Tables)
  - [x] `ReferencesView.tsx` (Author-year / Numbered toggle, add + BibTeX import, citation counts)
  - [x] `FiguresView.tsx` (Figure/Table/Equation CRUD, editable table cells, live MathML preview, reorder, hygiene warnings)
  - [x] `ReviewView.tsx` (Manuscript completeness, ethics/citation/hygiene audit, Plan Review)
  - [x] `TemplateView.tsx` (Presets, title block, typography/spacing/table/pagination controls, live white-paper preview)
  - [x] `SettingsView.tsx` (Themes, auto-save, plan comparison)
- [x] Wire everything cleanly inside `frontend/src/pages/WorkspacePage.tsx`

## M5 — Tests, Build & Live Project Verification
- [x] Write `backend/tests/test_api_workflow.py` covering full researcher flow + export + trash/restore + audit
- [x] Run backend `pytest` and `ruff check`
- [x] Run frontend `npm run lint` and `npm run build` (`tsc -b && vite build`)
- [x] Start live backend (`uvicorn`) and frontend (`vite`) servers and verify live health + interactive API flow
- [x] Update `paperwise-roadmap/PROGRESS.md` and `paperwise-roadmap/SUBTASKS.md` to 100% Done

## M6–M9 — Stage Progression, Data Lab, Athena Agents, Zero-Shift UX & Master Control
- [x] Proposal -> Thesis/Paper/Manuscript promotion + `Yes`/`No` Concept Map + University `.docx` template parser
- [x] Data & Analysis Lab (SPSS/Excel formulas, Pearson correlations, PNG chart generator) & Athena 5-Agent Selective Context Bus + section-by-section Humanize
- [x] Nib-folio logo (`favicon.svg`, `BrandLogo.tsx`), zero-shift sticky `54px` Studio Top Bar + `262px` overlay drawer (`docs/DESIGN_GUIDELINES.md`)
- [x] Isolated Master Control Admin Plane (`app.admin_main:app` on `:8001`, Vite Admin on `:5174`) with `SystemControl`, `ActionItem` tracker, `ActivityLog`, `test_admin_control.py`, and live `README.md` screenshots + `docs/MASTER_CONTROL_ADMIN.md`
