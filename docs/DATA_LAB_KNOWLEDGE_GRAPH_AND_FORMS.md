# Knowledge Graph, Surveys & Forms, and Data Lab

Design specification separating **Knowledge Graph** (qualitative meaning-making), **Surveys & Forms** (questionnaire design & data collection), and **Data & Analysis Lab** (analysis of uploaded datasets & imported survey response results) inside Paperwise without duplicating features.

---

## 1. Non-Duplicated Room Separation

1. **Knowledge Graph** (`?view=playground`):
   - **Obsidian Graph**, **Domain Sunburst**, **Card Board**, and **Idea Scratchpad** in a single calm room with Athena whole-graph analysis.
   - Qualitative theme co-occurrence links discovered in **Data & Analysis Lab** can be pushed directly into the Knowledge Graph with 1 click (`Send to Knowledge Graph →`).
2. **Surveys & Forms** (`?view=surveys`):
   - Visual form designer, shareable public collection link (`/survey/:token`), live response preview, 1-click Google Apps Script (`.gs`) export, and `Sync live snapshot → Data Lab`.
3. **Data & Analysis Lab** (`?view=data` — strictly for analysis, no form builder):
   - **Read-only originals & live survey response results**: Upload datasets/transcripts or import/refresh **survey response results** (`Import response results` / `Refresh response results`) as read-only snapshots.
   - **Editable working copies**: Explicitly branch any read-only file (`Duplicate working copy`) before editing, running Excel/SPSS formulas, Pearson `r` correlations, and PNG charts.

| Room | Primary Audience | Core Capabilities | Output to Manuscript |
| :--- | :--- | :--- | :--- |
| **Knowledge Graph** (`?view=playground`) | Qualitative / Mixed | Obsidian Graph, Domain Sunburst, Card Board, Scratchpad + Athena whole-graph analysis | Exports theme-by-theme evidence digest directly into `Findings` & `Discussion` |
| **Surveys & Forms** (`?view=surveys`) | Quantitative / Mixed | Shareable public form + Athena objective alignment + 1-click Google Apps Script (`.gs`) export | Saves instrument table to `Methods` / `Appendix`; sends response results to **Data Lab** |
| **Data & Analysis Lab** (`?view=data`) | Quantitative / Mixed | Read-only datasets & survey response results + editable working copies, formulas, Pearson `r`, PNG charts | Saves tables/charts to `Figures`; pushes qualitative links to **Knowledge Graph** |

---

## 2. Athena Whole-Graph Analysis (Selective Context Bus)

Instead of sending raw 50-page transcripts on every prompt:
1. Paperwise sends only the **graph digest** (`nodes`, `edges`, `degree centrality`, `orphan nodes without evidence`, and `contradiction pairs`) to **Athena Analyst**.
2. Athena returns:
   - **Theme synthesis** with exact `[filename · L#]` citations,
   - **Tension / negative-case callouts** (`No` links),
   - **Suggested Discussion prompts** so the researcher writes the interpretation with full evidence visibility.

---

## 3. Questionnaire Builder + Google Apps Script (`FormApp`) Workflow

Researchers frequently draft survey items inside their proposal (`Methods` / `Appendix`) and then manually re-type every question into Google Forms. Paperwise closes this loop:

```text
1. Draft items in Data Lab → Questionnaire
   (Short Text, Paragraph, Multiple Choice, Checkboxes, Likert Scale 1–5/7, Grid)
        │
        ▼
2. Click "Export Google Apps Script (.gs)"
   → Paste into https://script.google.com → Run createPaperwiseForm()
   → Google Form + linked Response Sheet created automatically
        │
        ▼
3. Download responses CSV from Google Forms / Sheets
   → Upload into Data Lab → Datasets & Stats (0 LLM token descriptive stats + charts)
```

### Supported Item Types → `FormApp` Mapping

| Paperwise Field Type | Google Apps Script API | Notes |
| :--- | :--- | :--- |
| `short_text` | `form.addTextItem()` | Demographics, participant ID |
| `paragraph` | `form.addParagraphTextItem()` | Open-ended qualitative responses |
| `multiple_choice` | `form.addMultipleChoiceItem().setChoiceValues([...])` | Single-select nominal items |
| `checkboxes` | `form.addCheckboxItem().setChoiceValues([...])` | Multi-select items |
| `likert_scale` | `form.addScaleItem().setBounds(1, 5).setLabels(low, high)` | 5-point or 7-point Likert scales |
| `likert_grid` | `form.addGridItem().setRows([...]).setColumns([...])` | Multi-item construct batteries |

### Generated `.gs` Template Example

```javascript
function createPaperwiseForm() {
  var form = FormApp.create('Study Questionnaire — Paperwise');
  form.setDescription('Generated from Paperwise Research Studio.');
  form.setCollectEmail(false);

  // Example: Likert Scale Item
  form.addScaleItem()
    .setTitle('I felt motivated during weekly peer feedback sessions.')
    .setBounds(1, 5)
    .setLabels('Strongly disagree', 'Strongly agree')
    .setRequired(true);

  // Example: Multiple Choice Grid (Construct Battery)
  form.addGridItem()
    .setTitle('Rate each study support factor')
    .setRows(['Peer feedback clarity', 'Instructor guidance', 'Schedule flexibility'])
    .setColumns(['1 - Very low', '2', '3', '4', '5 - Very high'])
    .setRequired(true);

  var sheet = SpreadsheetApp.create('Study Responses — Paperwise');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log('Form edit URL: ' + form.getEditUrl());
  Logger.log('Form live URL: ' + form.getPublishedUrl());
  Logger.log('Response Sheet URL: ' + sheet.getUrl());
}
```
