# Paperwise — Next-Phase Task List & Trusted Repositories

Actionable build list following the current prototype, mapped to verified MIT-licensed open-source repositories.

---

## Phase 1 — Core Hierarchy & Editor Polish (Completed in Current Repo)

- [x] Official `shadcn/ui` setup (`frontend/components.json`, Tailwind v4 tokens mapped to `Paper`, `Ink`, `Slate`, `Auto`, plus `AlertDialog`, `DropdownMenu`, `Progress`, `Empty`, `Button`, `Card`, `Dialog`).
- [x] Single navigation system: permanent `262px` left sidebar (`WorkspacePage.tsx`) + mobile drawer; minimal `54px` top bar (`project name`, `Export`, `account`).
- [x] Whole-card clickability + `⋯` `DropdownMenu` + `AlertDialog` confirmation (`ProjectsPage.tsx`, `AdminApp.tsx`).
- [x] `StageHomeView.tsx` split into Manuscript Outline list (status + `tabular-nums` word count) and separate Research Tools strip, with 1 primary CTA.
- [x] Mindmap stopword/phrase extraction fix (`backend/app/services/ai.py`) + `"Humanize"` renamed to `"Athena Polish"` across UI copy.
- [x] Upgraded Manuscript Writing Sheet with formatting toolbar, LaTeX equation presets, and Live Sheet split preview (`WriteView.tsx`, `TableFigureModal.tsx`).

---

## Phase 2 — Rich Editor, LaTeX Math & Notion Integration

| Task | Recommended Repo / Package | License | Scope & Notes |
| :--- | :--- | :--- | :--- |
| Upgrade `<textarea>` sheet to block-based rich editor (headings, tables, citation chips, slash menu) | [`ueberdosis/tiptap`](https://github.com/ueberdosis/tiptap) (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-table`) | MIT (core & open extensions) | Keep Markdown/JSON round-tripping so `.docx` and `.md` exporters in `backend/app/services/` continue working without rewriting the backend export engine. |
| Full LaTeX math typesetting (`$...$` and `$$...$$`) in editor + live preview | [`KaTeX/KaTeX`](https://github.com/KaTeX/KaTeX) (`katex`) | MIT | Render LaTeX cleanly in the browser while keeping OMML/MathML conversion on `.docx` export. |
| Opt-in Notion workspace sync (push/pull Literature Review notes & section outlines) | [`makenotion/notion-sdk-js`](https://github.com/makenotion/notion-sdk-js) (`@notionhq/client`) | MIT | Store user Notion OAuth/integration token encrypted per user; sync only explicit selected pages/databases (never auto-dump the entire thesis). |

### Phase 2 Checklist
- [ ] Replace `<textarea>` inside `WriteView.tsx` with a Tiptap editor instance preserving cursor-safe `[[fig]]`, `{{fig}}`, and `((cite_key))` atomic nodes.
- [ ] Render inline `$...$` and block `$$...$$` formulas via `katex.renderToString(..., { throwOnError: false })`.
- [ ] Add `POST /api/projects/{id}/integrations/notion/sync` to import tagged Notion literature notes as indexed source files (`[Notion: <Page> · L#]`) and export section outlines.

---

## Phase 3 — Obsidian-Style Qualitative Knowledge Graph inside Data Lab

| Task | Recommended Repo / Package | License | Scope & Notes |
| :--- | :--- | :--- | :--- |
| Interactive graph canvas for qualitative themes, codes, and evidence links | [`xyflow/xyflow`](https://github.com/xyflow/xyflow) (`@xyflow/react`) **or** [`vasturiano/react-force-graph`](https://github.com/vasturiano/react-force-graph) (`react-force-graph-2d`) | MIT | Use `react-force-graph-2d` for an Obsidian-style force-directed cluster view (hundreds of coded nodes + zoom/filter), or `@xyflow/react` for structured argument mapping. |
| Unified Data Lab modes (Quantitative Stats vs Qualitative Knowledge Graph) | In-repo (`DataAnalysisView.tsx` + `backend/app/services/agents.py`) | — | Connect Data Lab uploads (interview transcripts, field notes) directly to graph nodes and let **Athena Analyst** synthesize graph clusters into `Discussion` briefs. |

### Phase 3 Checklist
- [ ] Add a `Qualitative Knowledge Graph` tab inside **Data & Analysis Lab** (`DataAnalysisView.tsx`) so qualitative coding and quantitative SPSS/CSV analysis share one Data Lab room.
- [ ] Link every graph node to source lines (`file_id`, `line`), participant quotes, and `Yes` (supports) / `No` (contradicts / negative case) / `Neutral` edges.
- [ ] Add `POST /api/projects/{id}/data/knowledge-graph/analyze` so **Athena Analyst** inspects node centrality, isolated gaps, and `No` contradictions to generate a cited Discussion synthesis.

---

## Phase 4 — Questionnaire Builder & Google Apps Script (`FormApp`) Export

| Task | Recommended Repo / Package | License | Scope & Notes |
| :--- | :--- | :--- | :--- |
| Questionnaire & survey schema builder (no restrictive AGPL survey-library lock-in) | In-repo React + `shadcn/ui` primitives (`Dialog`, `Card`, `Table`, `Select`) | MIT (in-repo) | Build directly on `frontend/src/components/ui/` rather than adding AGPL/commercial survey engines (e.g., SurveyJS Creator requires commercial licensing for full builder use). |
| Official Google Apps Script (`FormApp`) generator | [Google Apps Script `FormApp` Reference](https://developers.google.com/apps-script/reference/forms/form-app) | Official API | Generate a self-contained `.gs` script (`FormApp.create()`, `addTextItem()`, `addParagraphTextItem()`, `addMultipleChoiceItem()`, `addCheckboxItem()`, `addScaleItem()`, `addGridItem()`) + linked Google Sheet instructions. |

### Phase 4 Checklist
- [ ] Add a `Questionnaire` sub-room in **Data Lab** (or **Research Tools**) where researchers draft items (`text`, `paragraph`, `multiple_choice`, `checkbox`, `likert_scale`, `grid`).
- [ ] Let Athena propose draft survey questions grounded in the project's `objectives` and `framework` sections.
- [ ] Export runnable **Google Apps Script (`.gs`)** that creates the Google Form + links a response Google Sheet, ready to export CSV responses straight back into Paperwise Data Lab.
