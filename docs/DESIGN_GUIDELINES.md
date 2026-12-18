# Paperwise — Design Guidelines

A calm, distraction-free writing studio for researchers. Every pixel prioritizes clarity, focus, and predictable visual hierarchy.

## 1. Navigation & Workspace Chrome
- **Single Navigation System (Collapsible Left Sidebar)**: Desktop (`>= 768px`) shows a persistent `262px` left sidebar that collapses to a compact `76px` icon + 1-word micro-keyword rail (`localStorage` persisted) so scholars can maximize canvas/editor space on demand. Mobile (`< 768px`) collapses the exact same sidebar into an overlay drawer (`Escape` or backdrop click closes it).
- **Clean Studio Top Bar (`54px`)**: Reserved strictly for the active project title + stage badge, **Export** (Stage 2+), and **Account** (`All projects`, `Template & Settings`, `Sign out`). Never duplicate sidebar rooms as top-bar pills.
- **Consistent Content Measures**:
  - Standard room / editor split: `max-width: 1040px`, centered.
  - Focused solo editor (`Hide AI`): `max-width: 72ch`, centered.
  - Visual Knowledge Graph canvas (`Obsidian Graph`, `Domain Sunburst`, `Card Board`, `Idea Scratchpad`): `max-width: 1180px`, centered, collapsible inspector.

## 2. Hierarchy & Interactive Patterns (`shadcn/ui`)
- **One primary filled button per screen**: Never place filled primary buttons on every card or highlight backmatter (`Acknowledgments`) as the default CTA.
- **Whole-target clickability**: Project cards and Study Home outline rows open on click; destructive actions (`Delete`) live inside a `⋯` `DropdownMenu` backed by an `AlertDialog` confirmation.
- **Outline vs Tools Separation**: `Study Home` displays manuscript/proposal sections as a clean list (status dot, badge, `tabular-nums` word count) and renders `Research tools` (`Knowledge Graph`, `Sources`, `Data Lab`, `University Template`) in a separate strip below.

## 3. Typography, Tokens & AI Transparency
- **Fonts**: `Newsreader` (serif headings & prose), `Instrument Sans` (UI controls), `JetBrains Mono` (tags, formulas, metrics).
- **4-Level Semantic Surfaces**: `--bg` → `--panel` → `--surface` → `--surface-subtle`, mapped to `shadcn/ui` tokens across `Paper`, `Ink`, `Slate`, and `Auto` themes.
- **Opt-In Athena Framing**: `Discuss` and `AI Points` help researchers write from cited lines (`[file · L#]`); `AI Draft` is opt-in reference prose; `Athena Polish` improves clarity and cadence (never framed as `"Humanize"`).
