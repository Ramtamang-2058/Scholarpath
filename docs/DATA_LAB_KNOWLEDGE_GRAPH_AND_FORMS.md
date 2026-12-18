# Data Lab: Obsidian-Style Knowledge Graph & Questionnaire Builder

Design specification for unifying qualitative meaning-making and quantitative survey collection inside Paperwise's **Data & Analysis Lab**.

---

## 1. Why Qualitative Knowledge Graph Belongs in Data Lab

Right now, **Mindmap** sits as a pre-writing brainstorming room, while **Data & Analysis Lab** holds CSV/XLSX stats and qualitative transcripts. For qualitative and mixed-methods researchers, **meaning-making happens during data analysis**:

1. **Quantitative researchers** use Data Lab for:
   - Cleaning CSV/XLSX datasets, running SPSS/Excel formulas (`mean()`, `sd()`, `sum()`), Pearson `r` correlations, and generating PNG charts.
2. **Qualitative researchers** use Data Lab for:
   - Coding uploaded interview transcripts, field notes, and literature PDFs into an **Obsidian-style Knowledge Graph** where codes, participant quotes (`[Interview_04.docx · L38]`), and theoretical concepts connect via `Yes` (corroborates), `No` (negative case / tension), and `Relates` edges.
   - Letting **Athena Analyst** inspect the entire graph to detect:
     - **Dense clusters** (major emerging themes for `Findings`),
     - **Negative-case contradictions** (`No` edges that belong in `Discussion`),
     - **Under-supported claims** (concept nodes with 0 indexed evidence lines).

### Proposed Data Lab Sub-Tabs

| Tab | Primary Audience | Core Capabilities | Output to Manuscript |
| :--- | :--- | :--- | :--- |
| **Datasets & Stats** | Quantitative / Mixed | Upload `.csv`/`.xlsx`, clean rows, Excel/SPSS formulas, Pearson `r`, PNG charts | Saves tables/charts to `Figures` and compact stats summary to `Findings` brief |
| **Knowledge Graph** | Qualitative / Mixed | Obsidian-style connected graph of Codes, Themes, Quotes & `Yes`/`No` edges + Athena whole-graph analysis | Exports theme-by-theme evidence digest directly into `Findings` & `Discussion` |
| **Questionnaire** | Quantitative / Mixed | Visual form designer + Athena objective alignment + 1-click Google Apps Script (`.gs`) export | Saves instrument table to `Methods` / `Appendix`; imports CSV responses back to **Datasets & Stats** |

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
