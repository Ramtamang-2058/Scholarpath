# Paperwise — Implementation Progress

## Stack (chosen)
- **Frontend**: React 18 + TypeScript + Vite. Simple component architecture; structured section editor (textarea-based MVP, TipTap-ready data model).
- **Backend**: Python 3.12 + FastAPI + SQLAlchemy 2 + Pydantic v2 + JWT auth (python-jose/passlib).
- **DB**: SQLite for local dev (`DATABASE_URL` env). Postgres-ready via SQLAlchemy URL switch.
- **Storage**: local `uploads/` for dev; storage key abstraction for S3 later.
- **AI**: provider abstraction. Uses `OPENAI_API_KEY`/`OPENAI_BASE_URL`/`AI_MODEL` if set; falls back to deterministic grounded heuristic guidance (no external call) so product works offline.
- **Export**: Markdown export implemented; DOCX/PDF pipeline marked next (requires template engine).

## Status Legend
- [x] done
- [~] partial/foundation
- [ ] planned

## Milestones

### M0 — Foundation / Repo
- [x] Product blueprint (`PRODUCT.md`)
- [x] Progress tracking (`docs/PROGRESS.md`)
- [x] Env guidelines (`docs/ENV.md`, `.env.example`)
- [x] Git repo, `.gitignore`, README
- [x] Backend project skeleton
- [x] Frontend Vite React TS scaffold

### M1 — Backend Core
- [x] Config/env settings
- [x] DB session + models (User, Project, Section, Version, SourceFile, Figure)
- [x] Auth: register/login/me, JWT bearer, password hashing
- [x] Projects CRUD scoped to user
- [x] Sections upsert/autosave
- [x] Version snapshots create/list/restore
- [x] File upload/list/delete (local storage)
- [x] Figures/tables/equations CRUD + ordering
- [x] AI guidance endpoint (provider abstraction + fallback)
- [x] Export markdown endpoint
- [x] CORS, health, startup init

### M2 — Frontend Product UI
- [x] App shell/layout, routing, auth screens
- [x] Project list/create
- [x] Writing workspace: section nav, editor, autosave, save status
- [x] AI panel: points/draft-reference/confused box (reference only, no insert)
- [x] Files panel: upload, tree by section, delete
- [x] Figures/tables/equations panel: create/edit/reorder/caption/auto-number
- [x] Version history: list, diff, restore
- [x] Template/settings basics
- [x] Markdown export download/copy

### M3 — Quality / Product Hardening
- [~] Input validation and error states
- [~] Responsive minimal layout
- [ ] Automated tests (backend unit/API) - add basic smoke tests
- [ ] DOCX/PDF export with templates
- [ ] Real PDF/DOCX text extraction and source-grounded chunk citations
- [ ] Billing/quotas enforcement
- [ ] Deployment config (Docker/CI)

## Known Gaps / Honest Notes
- Editor is structured textarea, not TipTap/ProseMirror; data model keeps content JSON-ready.
- AI fallback is deterministic guidance, not LLM; set env keys for real model.
- File extraction/indexing is basic metadata/storage; no PDF chunk grounding yet.
- DOCX/PDF export not implemented; Markdown export implemented.
- SQLite dev default; use Postgres in production.
- Auth is JWT bearer in localStorage for MVP; production should use httpOnly refresh cookies + CSRF strategy.
