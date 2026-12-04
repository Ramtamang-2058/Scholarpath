# Paperwise — Professional Researcher Edition Plan

## Goal
Transform the initial Paperwise/Scholarpath rough sketch into a complete, live, full-stack research writing platform tailored for **professional researchers** (PhD candidates, faculty, principal investigators, and independent researchers writing theses, research papers, and journal manuscripts).

## Core Principles (Preserved & Elevated)
1. **Researcher owns every word**: AI facilitates thinking (Discuss → Brief → Grounded Points → Reference-only Draft → Audit), never auto-inserting prose into the manuscript.
2. **Line-level source grounding**: Uploaded PDFs, DOCX, TXT, and MD files are parsed into numbered lines; every AI claim links directly to `(filename, line_number)` in a slide-over Source Drawer.
3. **Structured authorship**: Headings (`#`, `##`), cross-references (`{{id}}`), placed objects (`[[id]]`), inline citations (`((id))`), and equations (`\frac`, `\sum`, Greek, etc.) compile dynamically into a live Print Preview, Contents, List of Figures/Tables/Equations, References, Markdown, and `.docx`.
4. **Nothing is ever lost**: 8-second auto-save snapshots (capped at 60 pruning oldest auto-saves), manual named snapshots, word-level LCS diffing, safe Restore (snapshot-before-restore), and Soft Trash / Restore / Confirm Delete Forever.
5. **Professional research workflow**: Project Plan generator, Boolean Keyword Builder, Title Screening (`Yes` / `Maybe` / `No`), Per-Paper Stance & Cross-Paper Consensus, Section Hygiene enforcement, and Manuscript Review/Standards Audit.

---

## Architecture & Milestones

### Milestone 1 — Planning & Tracking Workspace (`paperwise-roadmap/`)
- Create `PLAN.md`, `PROGRESS.md`, and `SUBTASKS.md`.
- Keep `PROGRESS.md` and `SUBTASKS.md` updated in real time throughout implementation.

### Milestone 2 — Backend Data Model, Migrations & File Parsing
- Extend SQLAlchemy models in `backend/app/models/entities.py` and add safe SQLite auto-migration on startup (`ALTER TABLE` for new columns on existing DBs + new tables):
  - `Project`: `topic`, `plan_json` (10-step AI plan), `themes_json` (customizable literature/section themes)
  - `SourceFile`: `status` (`active` | `trash`), `lines_json` (list of extracted lines), `analysis_json` (stance, summary, key points with line numbers, agree/disagree, researcher notes)
  - `SectionState`: `discuss_json`, `brief_text`, `brief_finalized`, `done_points_json`
  - `Reference`: `cite_key`, `authors`, `year`, `title`, `venue`, `doi_url`
  - `ScreeningItem`: `title`, `verdict` (`yes` | `maybe` | `no`), `reason`, `decision` (`pending` | `keep` | `skip`)
  - `Figure`: support `ref_key`, `kind` (`figure` | `table` | `equation`), `section_key`, `caption`, `data_json` (table cells, LaTeX, or image asset), `order`
- Implement `backend/app/services/parser.py`: real line-by-line text extraction for `.pdf` (`pypdf`), `.docx` (`python-docx`), `.txt`, `.md`, `.csv`.
- Add Trash / Restore / Permanent Delete endpoints and Source Lines viewer endpoint (`GET /projects/{id}/files/{fid}/lines`).

### Milestone 3 — Grounded AI, Research Workflow, Export & Audit APIs
- Upgrade `backend/app/services/ai.py`:
  - **Discuss**: method- and section-aware Socratic conversation + brief finalization.
  - **Grounded Points & Draft Reference**: scans `lines_json` of active project files, matches keywords from section/brief/topic, and returns exact `(file_id, filename, line_number, excerpt)` citations (never fabricating sources; marking ungrounded when no file matches).
  - **Confused? Ask**: context-aware Q&A for research terminology and section guidance.
  - **Research Tools**: 10-step Project Plan generator, 3 Boolean Keyword Sets (`Core`, `Wider context`, `Methods`), Title Screening classifier, Per-Paper Stance & Cross-Paper Consensus analyzer.
  - **Manuscript Audit**: checks missing sections, missing ethics reference in Methods, uncited references, broken `{{id}}`/`((id))` markers, and figures/tables in Literature Review.
- Implement `backend/app/services/exporter.py`:
  - **DOCX export** (`GET /projects/{id}/export/docx`) using `python-docx` respecting Master Template (title block, font, size, line spacing, margins, heading numbering, resolved figure/table/equation numbers, styled tables, formatted References list).
  - **Enhanced Markdown export** (`GET /projects/{id}/export/markdown`) resolving headings, object tags, citations, and appending References.
- Add CRUD endpoints for References (including BibTeX import), Screening Items, Paper Analysis, Discuss/Brief, Project Plan/Template updates, and Demo Seed (`POST /projects/seed-demo`).

### Milestone 4 — Full Paperwise Researcher Frontend
- **Design System**: Load `Newsreader` & `Instrument Sans`, implement `Paper` (light), `Ink` (dark), `Slate` (premium), and `Auto` themes, dynamic template CSS vars (`--wf`, `--wsz`, `--wlh`, `--wps`), responsive layout (`< 820px`), accessible focus rings and ARIA labels, toast notifications.
- **Auth & Projects Hub**:
  - Clean editorial Sign In / Create Account + **"Load Sample Research Project"** one-click demo seeding for instant exploration.
  - **Start a Project Wizard**: Topic/RQ, Document Type (`thesis`, `research_paper`, `manuscript`), Method (`qualitative`, `quantitative`, `mixed`), builds interactive 10-step Research Plan.
- **Workspace Shell & Screens**:
  1. **Overview & Plan**: 10-step project plan, progress dashboard, section word counts, quick actions.
  2. **Find & Screen Papers**: 3 boolean keyword sets with Copy & Scholar/OpenAlex links, filter configurator, Title Screener (paste titles → Yes/Maybe/No → Keep/Skip), and Uploaded Paper Analyzer (stance, key points with line links, cross-paper consensus bars, I agree / I disagree).
  3. **Write (per section + themes)**:
     - Dynamic sections by `doc_type` & `method` (e.g. Results vs Findings, Abstract, Declarations, Cover letter).
     - Theme chips + **Read all** + **+ Add theme** for Literature Review.
     - Sticky AI panel (`Discuss` / `AI points` / `AI draft` with `user-select: none` and no copy button + `Confused? Ask here`).
     - Template-styled writing box with `Refer to`, `Place here`, `Cite` quick-insert buttons, 8s auto-save, and live **Print Preview** (numbered headings, MathML equations, Academic/Grid/Minimal tables, figure placeholders, resolved citations).
  4. **Source Line Drawer**: Right slide-over showing full numbered file lines with highlighted cited line (`Escape` to close).
  5. **Files**: Section tree (`Literature review`, `Methods`, `Findings`, `General`), section hygiene notes, real multi-format upload, dependency-aware Move to Trash, Restore, and 2-click Delete Forever.
  6. **History**: Snapshot list (cap 60, `Auto` badge), named save, word-level LCS diff (`<ins>` / `<del>`) per section, safe Restore (snapshots current text first).
  7. **Contents**: Auto-generated TOC (levels 1–4) with estimated pages (`~p. N`), click-to-jump, List of Figures, List of Tables.
  8. **References**: Author-year vs Numbered style toggle, manual add + BibTeX import, citation counts, uncited warnings, delete warnings.
  9. **Figures**: Add/edit/reorder Figures, Tables (editable grid), Equations (live MathML preview), continuous vs by-chapter numbering, section-hygiene Move to Findings shortcut.
  10. **Review & Check**: Live manuscript audit checklist + Plan Review feedback.
  11. **Template**: Presets (`Thesis standard`, `Journal article`, `Report`), title block, typography, spacing, margins, numbering, table style, pagination, and live white-paper page preview.
  12. **Settings**: Theme selector, auto-save toggle, AI provider status, plan overview.

### Milestone 5 — Automated Testing, Build Verification & Live Runtime
- Write comprehensive backend pytest suite (`tests/test_api_workflow.py`) covering auth, project creation, section autosave, file upload/parse/lines/trash/restore, AI discuss/points/draft/screening/audit, figures/references, history/restore, and DOCX/Markdown export.
- Run `pytest`, `ruff check`, `tsc -b`, `vite build`, and `oxlint`.
- Start live backend (`uvicorn` on `:8000`) and frontend (`vite` on `:5173`) and verify end-to-end API + live app health in the running workspace.
