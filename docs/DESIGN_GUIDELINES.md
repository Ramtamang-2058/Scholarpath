# Paperwise — Design Guidelines

A calm, distraction-free writing studio for professional researchers. Every pixel prioritizes clarity, focus, and zero visual friction.

## 1. Zero-Shift Layout & Navigation
- **Never shift or stretch the writing canvas**: Toggling navigation must never resize or reflow `<main>`.
- **Single Studio Top Bar (`54px`)**: Holds the `☰` Navigation Drawer button, Paperwise mark, active project title, quick room pills (`Study Home`, `Mindmap`, `Sources`, plus `Data Lab` & `Export` once promoted beyond Proposal), and `All projects`.
- **Overlay Navigation Drawer (`262px`)**: Opens over the left edge with a soft backdrop (`Escape` or item click closes it). No persistent secondary sidebar crowds **Study Home** or **Playground**.
- **Consistent Content Measures**:
  - Standard room / editor split: `max-width: 1040px`, centered.
  - Focused solo editor (`Hide AI`): `max-width: 70ch`, centered.
  - Visual Mindmap Playground: `max-width: 1180px`, centered, collapsible inspector.

## 2. Minimalist Content Rules
- **One primary intent per screen**: Avoid stacking duplicate metrics, pricing tables, or long explanatory paragraphs inside workspace rooms.
- **Short, scannable labels**: Card hints stay to 1 concise line; use subtle status badges (`ok`, `warn`, word counts) instead of prose sentences.
- **Stage-gated visibility**: Proposal projects expose only Proposal rooms until promoted to a full Thesis, Research Paper, or Manuscript.

## 3. Typography & Surface Hierarchy
- **Fonts**: `Newsreader` (serif headings & prose), `Instrument Sans` (UI controls), `JetBrains Mono` (tags, formulas, metrics).
- **4-Level Surfaces**: `--bg` (canvas) → `--panel` (top bar / AI pane) → `--surface` (cards / editor sheet) → `--surface-subtle` (secondary pills).
- **Themes**: `Paper` (light), `Ink` (dark), `Slate` (cool academic), `Auto` (OS-matched).
