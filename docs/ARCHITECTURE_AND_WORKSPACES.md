# Paperwise: Multi-Workspace, Athena Agents & Control Plane Architecture

## 1. Core Architectural Philosophy
Research projects progress through distinct cognitive stages: **Proposal & Framing -> Concept Map & Scratchpad -> Literature Upload & Grounding -> Data & Empirical Analysis -> Manuscript Authoring, Athena Voice & Export**.

Dumping every raw PDF, dataset, scratchpad note, and draft chapter into one prompt degrades both UX and grounding accuracy:
1. **UI clutter**: Side-by-side panels and competing controls slow down serious writing.
2. **Token bloat**: Re-sending full PDFs, CSV rows, and unrelated sections wastes 70–95% of LLM tokens.

Paperwise solves both with **Zero-Shift Room Workspaces**, a **Selective Context Bus**, the **Athena 5-Agent Pipeline**, and an **Isolated Master Control Admin Plane**.

---

## 2. Zero-Shift Navigation & Stage Progression
- **Zero-Shift Chrome (`docs/DESIGN_GUIDELINES.md`)**: Every view uses a single sticky `54px` Studio Top Bar and a `262px` overlay navigation drawer (`☰` / `Escape`) so toggling navigation never resizes or shifts `<main>`.
- **Stage 1 (Proposal) -> Stage 2 (Full Study)**: Proposal projects expose focused Proposal sections + Mindmap first; clicking **Unlock full study** promotes the same project to `thesis`, `research_paper`, or `manuscript` while carrying Problem Statement & Objectives directly into `Introduction`.

---

## 3. Five Specialized Workspaces & Selective Context Bus

| Workspace | Private / Raw Artifacts | Compact Packet Shared Downstream |
|---|---|---|
| **1. Proposal & Plan** | 10-step checklist, rationale drafts | Research Aim Packet: title, stage, method, question, progress |
| **2. Playground & Mindmap** | Freeform scratchpad, drag node coordinates | Concept Outline Packet: Yes/No directed node relationships |
| **3. Literature Review** | Raw PDF/DOCX/image lines (`lines_json`) | Top-K keyword-matched lines `(file_id, line)` + stance |
| **4. Data & Analysis Lab** | Raw CSV/XLSX rows, chart scans, raw transcripts | Descriptive stats (`n`, `mean`, `SD`, Pearson `r`), SPSS/Excel formulas, PNG charts |
| **5. Write & Athena Review** | Chapter prose, LCS version snapshots, `.docx` template | Cross-reference & ethics audit + formatted `.docx` / `.md` export |

---

## 4. Athena 5-Agent System (`backend/app/services/agents.py`)

Executed via `POST /api/projects/{id}/agents/run` (or admin override `/admin-api/projects/{id}/agents/run`):

1. **Athena Router** (0 LLM tokens): Scopes the active stage/target section and reads only Selective Context Bus digests.
2. **Athena Ground**: Ranks indexed source lines locally (`lines_json`) and returns exact `[filename · L#]` evidence excerpts.
3. **Athena Analyst**: Computes descriptive stats, Pearson correlations, Excel/SPSS formula evaluations, and Pillow image/chart metadata locally (`0 LLM tokens`).
4. **Athena Voice**: Scores manuscript cadence, filler phrasing, and passive bloat (`Humanize`), also runnable section-by-section via `POST /api/projects/{id}/agents/humanize-all`.
5. **Athena Verifier**: Audits missing core sections, ethics declarations, uncited references, broken `{{ref}}` / `[[obj]]` markers, and literature figure hygiene.

---

## 5. Isolated Master Control Plane (`:8001` / `:5174`)
Platform governance lives cleanly outside `app.main:app`:
- **`app.admin_main:app` (`:8001`)**: Serves `/admin-api/*` and the built `dist-admin/` UI at `/admin` and `/`.
- **Capabilities**: Global switches (`SystemControl`: open registration, maintenance mode, default plan, AI mode, banner), `ActionItem` tracker, user plan/suspension controls, cross-user project controls, and cross-port `ActivityLog` trail (`:8000` + `:8001`). See [MASTER_CONTROL_ADMIN.md](MASTER_CONTROL_ADMIN.md).
