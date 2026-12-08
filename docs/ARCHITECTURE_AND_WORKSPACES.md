# Paperwise: Multi-Workspace, Selective Context Bus & Low-Token Multi-Agent Architecture

## 1. Core Architectural Philosophy
Research projects span distinct cognitive phases: **Proposal & Framing → Idea Playground & Concept Mapping → Literature Review → Data & Empirical Analysis → Drafting, Voice & Export**.

Putting every raw PDF, dataset, scratchpad note, and section draft into one shared AI prompt creates two major problems:
1. **UX clutter**: Researchers get overwhelmed when literature uploads, data analysis, and prose editing compete on the same screen.
2. **Token bloat & hallucination**: Sending entire PDFs, raw CSVs, and unrelated sections wastes 80–95% of LLM tokens and degrades grounding precision.

Paperwise solves both with **Modular Workspaces connected by a Selective Context Bus and Specialized Agents** (mirroring Antigravity's orchestrator + specialist subagent pattern).

---

## 2. Five Specialized Workspaces & What They Share

Each workspace owns its raw artifacts internally and publishes **only a compact, curated result packet** downstream:

| Workspace | What It Owns (Private / Raw) | What It Shares Downstream (Selective Result) | Where It Connects |
|---|---|---|---|
| **1. Proposal & Plan** | Problem drafts, 10-step checklist, stage status | **Research Aim Packet** (~45 tokens): Title, stage, method, core question | Seeds Concept Map & AI Guidance |
| **2. Playground & Concept Map** | Freeform scratchpad (`playground_text`), node coordinates, draft voice checks | **Concept Outline Packet** (~80 tokens): Key concepts, gaps, directed links | Sends structured briefs into `Introduction`, `Literature review`, `Methodology` |
| **3. Literature Review** | Full uploaded PDFs/DOCX/scans, screening rejects, raw line arrays | **Synthesized Literature Packet** (~150 tokens): Per-paper stance + top 3–5 keyword-matched lines `(file_id, line)` | Grounds `AI points`, `AI draft`, `Concept Map`, and `Discussion` |
| **4. Data & Analysis** | Raw CSV/TSV/XLSX rows, raw transcripts, scanned chart images | **Statistical & Theme Packet** (~120 tokens): Summary table (`n`, `mean`, `SD`, `range`) or coded motif counts + 3 quotes | Saves numbered Tables directly into `Findings` & shares summary brief |
| **5. Manuscript & Export** | Prose drafts, version diffs, university `.docx` template | **Audit & Export Package**: Cross-reference audit, formatted `.docx` & `.md` | Final submission |

> **Principle ("Share some result, never dump everything"):** Raw PDF text, raw spreadsheet rows, and private scratchpad notes stay inside their home workspace. Downstream agents retrieve only compact summaries or exact matched line excerpts.

---

## 3. Multi-Agent System & Token-Cost Reduction

Paperwise executes an orchestrated 5-agent pipeline (`backend/app/services/agents.py`, `POST /api/projects/{id}/agents/run`):

```text
[User / Workspace Action]
         │
         ▼
1. Router Agent (0 LLM tokens)
   - Identifies active workspace, target section, and required specialist agents.
   - Reads only the Selective Context Bus packets (~300–450 tokens total vs 15,000+ raw).
         │
         ├──► 2. Image / Scan Agent (Pillow local + Vision API on demand)
         │       - Extracts dimensions/format locally (0 tokens); runs Vision OCR only on upload.
         │       - Converts chart/page images into citeable plain-text lines stored once in DB.
         │
         ├──► 3. Literature Grounding Agent (Local BM25/keyword pre-filter first)
         │       - Scores all lines locally in Python (0 tokens) and passes ONLY top 3–5 lines.
         │       - Cuts literature prompt tokens by ~85–95% and prevents ungrounded citations.
         │
         ├──► 4. Data & Analysis Agent (Deterministic Python stats & motif coding)
         │       - Computes n, mean, median, min, max, SD, category counts, and word motifs in Python (0 tokens).
         │       - Emits compact table + 1-paragraph summary; never sends raw CSV rows to LLM.
         │
         └──► 5. Author Voice & Finalizer Agent (Local cadence/phrase check + Audit)
                 - Detects uniform cadence, stiff filler phrases, passive bloat, missing ethics/citations locally (0 tokens).
                 - Invokes LLM only for optional nuanced phrasing when configured.
```

### How Token Cost Is Kept Minimal
1. **Compute-first, LLM-second**: Statistics (`mean`, `SD`, frequencies), keyword screening, cadence scoring, word diffs, and outline numbering run in local Python/TypeScript at **zero token cost**.
2. **Parse & Index Once**: PDFs, DOCX files, spreadsheets, and scanned images are extracted once at upload into `lines_json` and `analysis_json`. Subsequent AI calls read pre-computed summaries instead of re-reading documents.
3. **Top-K Line Retrieval**: `Literature Grounding` ranks lines locally and sends at most ~5–10 short lines instead of full papers.
4. **Live Token Savings Meter**: `GET /api/projects/{id}/context-bus` compares estimated raw full-context tokens against selective packet tokens so researchers and teams can see exact savings in real time.

---

## 4. End-to-End Lifecycle Flow

1. **Start as Proposal**: Choose `Research proposal` (`Title & background`, `Problem statement`, `Objectives`, `Preliminary literature`, `Methodology & ethics`, `Work plan`).
2. **Explore in Playground**: Generate a source-grounded **Concept Map** and test phrasing in the **Idea Scratchpad** with the **Author Voice & Humanizer Coach**.
3. **Upload Directly in Literature Review**: Drop `.pdf`, `.docx`, `.txt`, or image scans inside the Literature Review section; click any paper chip to inspect exact lines.
4. **Analyze Datasets & Scans in Data & Analysis**: Upload `.csv`/`.xlsx` surveys, qualitative transcripts, or chart scans → generate summary tables → push directly into `Findings` & `Tables & Figures`.
5. **Promote & Export**: Click **Promote proposal** to expand seamlessly into a `Thesis`, `Research paper`, or `Journal manuscript`, upload your **College / University `.docx` template**, run the **Multi-Agent Finalizer**, and export `.docx` or `.md`.
