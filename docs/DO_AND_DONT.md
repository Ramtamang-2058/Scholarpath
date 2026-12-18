# Paperwise — What To Do & What Not To Do

Engineering, UI hierarchy, AI honesty, and security rules for anyone continuing Paperwise from this prototype.

---

## 1. Skills & Supply-Chain Security

- **DO** use only the official trusted UI skill source: [`github.com/shadcn-ui/ui`](https://github.com/shadcn-ui/ui) (`npx skills add shadcn/ui`), stored locally in `.agents/skills/shadcn/`.
- **DO NOT** install unvetted third-party skill repositories or copy unknown `SKILL.md` packs into `.agents/skills/`. Community clones and unverified skill files can smuggle prompt-injection instructions into coding agents.
- **DO NOT** rebuild the app outside React + TypeScript + Vite (`frontend/components.json` is already wired to `@/components/ui` and Tailwind CSS v4).

---

## 2. Visual Hierarchy & Navigation

- **DO** keep **one permanent left sidebar** (`262px` on desktop, slide-over drawer on mobile `< 768px`) showing status dots and `tabular-nums` word counts.
- **DO NOT** duplicate sidebar navigation as pill buttons in the top bar. Reserve the `54px` top bar for **project name + stage badge**, **Export**, and **account** (`All projects`, `Settings`, `Sign out`).
- **DO** keep **one primary filled button per screen** (e.g., `Continue <Section>` on Study Home, `Build my plan & open` on Projects).
- **DO** make whole cards and outline rows clickable targets, and put destructive actions (`Delete`) inside a `⋯` `DropdownMenu` backed by an `AlertDialog` confirmation.
- **DO NOT** put `Open` and `Delete` side-by-side on every card, put filled primary buttons on every card, or highlight backmatter (`Acknowledgments`) as the default primary action.
- **DO** separate the **Manuscript Outline** (list of sections with status badge and word count) from **Research Tools** (`Discussion & Mindmap`, `Sources`, `Data Lab`, `University Template`). Never mix tools and chapters into one flat card grid.

---

## 3. Editor, Formulas & Tables

- **DO** frame the editor as a unified manuscript sheet (integrated section header, live word count, formatting toolbar, inline citation/object chips, and optional side-by-side Live Sheet preview).
- **DO NOT** leave users inside an unframed bare `<textarea>` or raw `window.confirm` / `window.prompt` browser dialogs.
- **DO** support LaTeX math syntax (`$...$` inline, `$$...$$` display, plus MathML/export parity) and structured editable tables with clean `academic` (top/bottom rules) and `grid` styles.

---

## 4. Athena AI Framing & Source-Grounding Trust

- **DO** keep **Athena** clearly labeled and **opt-in**:
  - **Discuss** → researcher clarifies intent into a brief.
  - **AI Points** → Athena surfaces line-cited points (`[filename · L#]`) so the researcher can write in their own voice.
  - **AI Draft** → opt-in full draft reference for researchers who want drafted prose grounded in indexed sources.
  - **Athena Polish** → clarity, conciseness, and academic cadence suggestions.
- **DO NOT** label language polishing as `"Humanize"` or frame Paperwise as an AI-detector evasion tool.
- **DO NOT** ship broken stopword extraction or gibberish labels in concept maps/knowledge graphs (e.g., `"How & Secondary"` or `"Students Mechanisms"`). Every generated node must come from clean domain phrases or verified source excerpts.
- **DO NOT** fabricate citations, participant quotes, statistics, or source line numbers. When no source matches, display an explicit missing-source indicator.
