import io
import re
from pathlib import Path


def _split_into_lines(raw_text: str) -> list[str]:
    """Normalize extracted document text into readable, citeable lines."""
    lines: list[str] = []
    for block in raw_text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        cleaned = re.sub(r"\s+", " ", block).strip()
        if not cleaned:
            continue
        if len(cleaned) <= 220:
            lines.append(cleaned)
        else:
            # Break dense paragraphs into sentence-sized lines for exact source-line highlighting.
            sentences = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\[(])", cleaned)
            for s in sentences:
                s = s.strip()
                if s:
                    lines.append(s)
    return lines[:2000]


def extract_file_lines(filename: str, mime: str, content: bytes) -> tuple[str, list[str]]:
    """Extract plain text and numbered lines from PDF, DOCX, or text-like uploads."""
    ext = Path(filename).suffix.lower()
    text = ""

    if ext == ".pdf" or "pdf" in (mime or "").lower():
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(content))
            pages = []
            for page in reader.pages[:60]:
                pages.append(page.extract_text() or "")
            text = "\n".join(pages)
        except Exception:
            text = ""
    elif ext == ".docx" or "wordprocessingml" in (mime or "").lower():
        try:
            from docx import Document

            doc = Document(io.BytesIO(content))
            parts = [p.text for p in doc.paragraphs if p.text.strip()]
            for tbl in doc.tables:
                for row in tbl.rows:
                    row_txt = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                    if row_txt:
                        parts.append(row_txt)
            text = "\n".join(parts)
        except Exception:
            text = ""
    elif (
        ext in {".txt", ".md", ".csv", ".tsv", ".bib", ".json", ".tex"}
        or (mime or "").startswith("text/")
        or mime in {"application/json", "application/x-bibtex"}
    ):
        text = content[:500_000].decode("utf-8", errors="ignore")

    lines = _split_into_lines(text) if text.strip() else []
    normalized = "\n".join(lines)
    return normalized, lines


def infer_section_hint(filename: str, text: str, default_hint: str = "Literature review") -> str:
    """Classify uploaded file into Literature review, Methods, or Findings when unspecified."""
    name_l = filename.lower()
    head = (text[:1500] or "").lower()
    combined = f"{name_l} {head}"
    if any(k in combined for k in ("ethic", "consent", "interview_guide", "protocol", "questionnaire", "survey_instrument")):
        return "Methods"
    if any(k in combined for k in ("transcript", "finding", "survey_analysis", "dataset", "figure", "chart", "table", ".csv", ".xlsx", ".png", ".jpg")):
        return "Findings"
    if any(k in combined for k in ("paper", "article", "journal", "review", "doi", "abstract", ".pdf", ".bib")):
        return "Literature review"
    return default_hint
