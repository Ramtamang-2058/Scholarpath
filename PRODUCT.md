# Paperwise — Product Blueprint

## 1. Product Definition

**For**: students, researchers, and academics writing research papers, journal manuscripts, and theses.  
**Core value**: a minimal, premium writing workspace where AI guides the research/writing process step by step, while the researcher keeps authorship and control.  
**Not**: a generic AI essay writer, a full reference manager replacement, or a LaTeX IDE.

### Product Principles
- **Researcher owns the text**: AI suggests points, questions, structure, checks, and source-grounded notes; it does not silently write into the document.
- **Source-grounded**: every AI claim/note should point to a file/page/line or be marked ungrounded.
- **Minimal by default**: one task, one section, one clear next action. Advanced tools stay hidden until needed.
- **Never trap work**: autosave, version history, and export are core trust features, not premium lock-ins.
- **Academic integrity aware**: no detection-bypass claims; provide writing history and AI-use transparency.

## 2. Target Users / Jobs

| User | Job | Key need |
|---|---|---|
| Undergrad/Master's student | Finish thesis/chapter on deadline | Structure, guidance, formatting, confidence |
| PhD researcher | Draft/revise manuscript | Literature workflow, citations, versioning, export |
| Early-career academic | Submit journal manuscript | Journal template, standards checks, declarations/cover letter |

## 3. Core Product Surface

1. **Project setup** - topic, document type, method, template, files.
2. **Research workspace** - keyword ideas, search filters, paper screening (yes/maybe/no), per-paper analysis, consensus/gap.
3. **Writing workspace** - split view: AI points/draft-reference left, user editor right; hide/reveal; section-aware guidance.
4. **Sources/files** - tree by section, upload, parse, highlight exact source line, trash/restore.
5. **Figures/tables/equations** - insert, caption, auto-number, reorder, list of figures/tables/equations.
6. **Review** - plan review, standards checklist, word count, missing sections, citation issues.
7. **Export/history** - autosave, named snapshots, diff/restore, Markdown/DOCX/PDF export.

## 4. Architecture (Product-Level)

### Recommended Stack
- **Frontend**: TypeScript, React, Vite, TanStack Query, Zustand (small UI state), Tailwind or carefully scoped CSS system.
- **Editor**: TipTap/ProseMirror for rich structured document (headings, captions, citations, equations, comments). Prototype textarea is not enough for product.
- **Backend**: Python 3.12+, FastAPI, Pydantic v2.
- **Data**: PostgreSQL (prod), SQLite for local dev/tests; SQLAlchemy 2 + Alembic.
- **Cache/queue**: Redis + ARQ/Celery worker for file parsing, AI jobs, exports.
- **Storage**: S3-compatible object storage (MinIO local, Cloudflare R2/S3 prod) for uploads/exports.
- **AI**: provider abstraction (OpenAI-compatible/Groq/Gemini/OpenRouter). Store prompt templates, model, token usage, and grounding metadata.
- **Search/RAG**: pgvector or simple chunk index first; hybrid search later. Chunk uploaded PDFs/DOCX and cite chunk source.
- **Export**: python-docx for DOCX; Pandoc/Typst/WeasyPrint evaluation for PDF; template-driven.
- **Auth/payments**: email auth (Auth.js/custom JWT+refresh), Paddle/Lemon Squeezy for international MoR; local gateway later if needed.
- **Observability**: Sentry, structured logs, audit events, rate limits.

### System Shape
```text
Web App (React/TipTap)
  -> FastAPI API (auth, projects, docs, files, AI, export)
      -> PostgreSQL (metadata, versions, citations, usage)
      -> Object Storage (uploads, rendered exports)
      -> Redis/Worker (parse/embed/export/AI async jobs)
      -> AI Provider(s) (grounded prompts, quotas)
```

## 5. Domain Model (Initial)

| Entity | Key fields | Notes |
|---|---|---|
| User | id, email, plan, created_at | plan drives quotas |
| Workspace | id, owner_id, name | future team support |
| Project | id, workspace_id, title, doc_type, method, template_id, status | one paper/thesis |
| DocumentSection | id, project_id, key, order, content_json, word_count | structured editor content |
| SourceFile | id, project_id, section_hint, filename, storage_key, mime, status | uploaded/readable/trash |
| SourceChunk | id, file_id, page, line_start/end, text, embedding? | grounding unit |
| AIInteraction | id, project_id, section_key, type, prompt, output, sources[], tokens | audit + quota |
| Citation | id, project_id, source_file_id, style, fields, inline_key | citation manager later |
| Figure | id, project_id, section_key, kind, caption, number, asset_key/data | figure/table/equation |
| VersionSnapshot | id, project_id, label, auto, content_snapshot, created_at | git-like history |
| ExportJob | id, project_id, format, template_id, status, output_key | async export |
| UsageLedger | id, user_id, period, ai_calls, exports, storage_bytes | server-enforced limits |

## 6. AI Design (Critical)

### Allowed modes
- **Guide**: questions, outline, missing points, section checklist.
- **Research assist**: keyword sets, filters, screening suggestions, paper summary, consensus/gap.
- **Draft reference**: optional full draft in side panel; no direct insert; no copy button; clear “reference only”.
- **Review**: standards/clarity/completeness flags; no silent rewrite.

### Guardrails
- Every factual suggestion from sources includes source references.
- If grounding is missing, AI says “not found in your sources”.
- AI actions logged; user can view AI-use history.
- University/journal policies vary: product provides transparency, not compliance guarantees.

## 7. Freemium / Packaging

| Tier | Includes | Limit strategy |
|---|---|---|
| Free | 1 active project, core sections, AI points, source highlights, autosave, basic history, copy/Markdown export | server-side caps: AI calls, storage, exports |
| Premium | unlimited projects, AI draft/reference, full history, DOCX/PDF templates, citation styles, advanced themes, share/review | monthly/annual subscription |
| Institutional | seats, admin, shared templates, policy controls, SSO later | contract pricing |

**Never paywall**: access to user’s own content, basic export/copy, autosave.

## 8. MVP Scope (Build First)

### MVP (product-credible)
- Auth + workspace + project CRUD.
- Structured editor with sections, autosave, version snapshots.
- File upload/tree/trash; basic PDF/DOCX text extraction.
- AI points panel grounded to uploaded source chunks.
- Figures/tables/equations with auto-numbering.
- DOCX export (basic template) + Markdown export.
- Usage limits and billing plumbing design (feature flags from day 1).

### V1
- Real PDF export, citation manager/styles, standards checklists, paper screening workflow, collaboration comments.

### Later
- Team/institution admin, mobile-optimized editor, offline desktop (Tauri/Rust shell only if needed), journal submission integrations.

## 9. Key Risks / Decisions

- **Editor complexity**: TipTap/ProseMirror is the right long-term choice; textarea prototype will hit limits fast.
- **Grounding quality**: bad citations destroy trust; ship “source not found” over hallucinated precision.
- **Export fidelity**: DOCX/PDF template matching is harder than UI; test against real university/journal templates early.
- **AI cost**: cache, rate-limit, chunk aggressively, use smaller models for classification/screening.
- **Privacy**: unpublished manuscripts are sensitive; encryption at rest, clear data policy, deletion/export controls.
- **Payments in Nepal**: use MoR for international; verify tax/compliance before launch.

## 10. Next Build Step (Recommended)

**Create a real app skeleton in `RDS`**:

1. `backend/` FastAPI + SQLAlchemy + Alembic + SQLite dev.
2. `frontend/` React + TypeScript + Vite + TipTap.
3. Core APIs: auth, projects, sections, autosave, versions.
4. Move prototype UI into React components; replace textarea with structured editor.
5. Add file upload + chunk extraction pipeline.

**First vertical slice**: user signs in, creates thesis project, writes in one section with autosave + version snapshot + source upload. No AI yet until grounding pipeline exists.
