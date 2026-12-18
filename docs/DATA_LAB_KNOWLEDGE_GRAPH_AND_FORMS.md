# Knowledge Graph & Data Lab (`Datasets & Stats` + `Surveys & Forms`)

Design specification connecting qualitative meaning-making (**Knowledge Graph**) with quantitative collection and non-destructive dataset exploration (**Data & Analysis Lab**) inside Paperwise without duplicating features.

---

## 1. Non-Duplicated Architecture: One Knowledge Graph + Focused Data Lab

Rather than duplicating a second Knowledge Graph tab inside **Data & Analysis Lab**, Paperwise maintains **one unified `Knowledge Graph` room** (`Obsidian Graph` | `Domain Sunburst` | `Card Board` | `Idea Scratchpad`) and keeps **Data & Analysis Lab** focused on tabular datasets, statistics, and surveys—linked together by one-click shortcuts (`Knowledge Graph →` and `Send to Knowledge Graph →`).

1. **Knowledge Graph room** (`?view=playground`):
   - **Obsidian Graph**, **Domain Sunburst**, **Card Board**, and **Idea Scratchpad** in a single calm room with Athena whole-graph analysis.
   - Qualitative theme co-occurrence links discovered in **Data & Analysis Lab** can be pushed directly into the Knowledge Graph with 1 click (`Send to Knowledge Graph →`).
2. **Data & Analysis Lab** (`?view=data`):
   - **Datasets & Stats**: Read-only originals (`Upload`), read-only live survey snapshots (`Refresh from survey` updates in place when responses grow), and explicit editable **working copies** (`Duplicate working copy`), plus Excel/SPSS formulas, Pearson `r` correlations, and PNG charts.
   - **Surveys & Forms**: Visual form designer, shareable public collection link (`/survey/:token`), 1-click Google Apps Script (`.gs`) export, and live snapshot sync back to **Datasets & Stats**.

| Room / Tab | Primary Audience | Core Capabilities | Output to Manuscript |
| :--- | :--- | :--- | :--- |
| **Knowledge Graph** (`?view=playground`) | Qualitative / Mixed | Obsidian Graph, Domain Sunburst, Card Board, Scratchpad + Athena whole-graph analysis | Exports theme-by-theme evidence digest directly into `Findings` & `Discussion` |
| **Data Lab → Datasets & Stats** | Quantitative / Mixed | Read-only originals & live survey snapshots + editable working copies, formulas, Pearson `r`, PNG charts | Saves tables/charts to `Figures`; pushes qualitative links to **Knowledge Graph** |
| **Data Lab → Surveys & Forms** | Quantitative / Mixed | Shareable public form + Athena objective alignment + 1-click Google Apps Script (`.gs`) export | Saves instrument table to `Methods` / `Appendix`; syncs live read-only snapshot to **Datasets & Stats** |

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
