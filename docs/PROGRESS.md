# Paperwise — Implementation Progress

**Last Updated:** 2026-12-08  
**Current Release:** v2.0 Studio + Athena Multi-Agent + Master Control Admin

See [paperwise-roadmap/PROGRESS.md](../paperwise-roadmap/PROGRESS.md) and [paperwise-roadmap/SUBTASKS.md](../paperwise-roadmap/SUBTASKS.md) for the milestone breakdown.

## Milestones

### M0–M5 — Core Platform, Grounded AI, Editor & Export
- [x] Product blueprint (`PRODUCT.md`), environment docs (`docs/ENV.md`, `.env.example`), roadmap (`paperwise-roadmap/`)
- [x] Core DB models (`User`, `Project`, `Section`, `SectionState`, `Version`, `SourceFile`, `Figure`, `Reference`, `ScreeningItem`) + SQLite auto-migration
- [x] Multi-format line-level parser (`.pdf`, `.docx`, `.txt`, `.md`, `.csv`, `.xlsx`, images) + Trash/Restore/Lines endpoints
- [x] Grounded AI (`Discuss`, `AI points`, `AI draft`, `Ask`, `Keywords`, `Screening`, `Audit`), Print Preview, MathML, Word (`.docx`) & Markdown export

### M6 — Proposal Progression, Mindmap & University Templates
- [x] Stage-gated Proposal Studio -> full Thesis/Paper/Manuscript promotion (`POST /api/projects/{id}/promote`) carrying Proposal briefs into Introduction
- [x] Interactive `Yes` / `No` Concept & Mindmap Playground (`POST /api/projects/{id}/concept-map/generate`) + Idea Scratchpad
- [x] University `.docx` template uploader extracting page size, margins, and fonts (`POST /api/projects/{id}/template/upload`)

### M7 — Data & Analysis Lab + Athena Multi-Agent System
- [x] SPSS/Excel formula evaluator (`mean()`, `sd()`, `sum()`, etc.), Pearson correlations, cleaning diagnostics, and downloadable PNG chart generation
- [x] **Athena** 5-agent Selective Context Bus (`Router`, `Ground`, `Analyst`, `Voice`, `Verifier`) + section-by-section `Athena Humanize` (`POST /api/projects/{id}/agents/humanize-all`)

### M8 — Minimalist Zero-Shift Brand & UX
- [x] Geometric nib-folio SVG icon (`favicon.svg`, `BrandLogo.tsx`) & design rules (`docs/DESIGN_GUIDELINES.md`)
- [x] Sticky `54px` Studio Top Bar + `262px` overlay navigation drawer (zero horizontal shift or vertical jump) + collapsible Mindmap inspector

### M9 — Isolated Master Control Admin Plane (`:8001` / `:5174`)
- [x] Separate Admin FastAPI app (`app.admin_main:app` on `:8001`) + Admin React console (`admin.html` / `vite.admin.config.ts` on `:5174`, served directly at `/admin` on `:8001`)
- [x] Admin models (`SystemControl`, `ActionItem`, `ActivityLog`, `User.is_active` / `User.is_admin`) with live enforcement across Researcher API `:8000`
- [x] `README.md` with live high-DPI screenshots + `docs/MASTER_CONTROL_ADMIN.md` + `17 passed` pytest suite + zero-error `oxlint` and production builds
