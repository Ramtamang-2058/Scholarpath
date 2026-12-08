import io
import re
from pathlib import Path

from docx import Document

ALLOWED_FONTS = ("Times New Roman", "Georgia", "Newsreader", "Instrument Sans")


def _clamp_margin(val: float | None, fallback: float = 1.25) -> str:
    if val is None or val <= 0:
        val = fallback
    val = max(0.25, min(3.0, val))
    rounded = round(val, 2)
    return f"{rounded:.2f}".rstrip("0").rstrip(".") or "1.25"


def parse_university_template(filename: str, content: bytes) -> dict:
    """Extract font, size, spacing, margins, and citation hints from an uploaded college/university template."""
    ext = Path(filename).suffix.lower()
    extracted: dict = {
        "name": f"University: {Path(filename).stem[:32]}",
        "custom_template_name": Path(filename).name,
    }

    if ext == ".docx":
        try:
            doc = Document(io.BytesIO(content))
            if doc.sections:
                sec = doc.sections[0]
                if sec.top_margin:
                    extracted["margin_top"] = _clamp_margin(sec.top_margin.inches)
                    extracted["margin"] = extracted["margin_top"]
                if sec.bottom_margin:
                    extracted["margin_bottom"] = _clamp_margin(sec.bottom_margin.inches)
                if sec.left_margin:
                    extracted["margin_left"] = _clamp_margin(sec.left_margin.inches)
                if sec.right_margin:
                    extracted["margin_right"] = _clamp_margin(sec.right_margin.inches)

            normal = doc.styles["Normal"] if "Normal" in doc.styles else None
            if normal is not None:
                if normal.font and normal.font.name:
                    fn = normal.font.name
                    extracted["font"] = fn if fn in ALLOWED_FONTS else "Times New Roman"
                if normal.font and normal.font.size:
                    pt = round(normal.font.size.pt)
                    if 9 <= pt <= 16:
                        extracted["size"] = pt
                pf = normal.paragraph_format
                if pf and pf.line_spacing and isinstance(pf.line_spacing, (int, float)):
                    ls = float(pf.line_spacing)
                    if ls <= 1.25:
                        extracted["lh"] = "1.15"
                    elif ls <= 1.75:
                        extracted["lh"] = "1.5"
                    else:
                        extracted["lh"] = "2"
                if pf and pf.space_after:
                    sp = round(pf.space_after.pt)
                    extracted["ps"] = "0" if sp <= 2 else ("6" if sp <= 9 else "12")

            # Scan document text for institution/citation style hints
            full_text = "\n".join(p.text for p in doc.paragraphs[:60] if p.text.strip())
            if not extracted.get("font"):
                for f_opt in ALLOWED_FONTS:
                    if f_opt.lower() in full_text.lower():
                        extracted["font"] = f_opt
                        break
            if any(k in full_text.lower() for k in ("ieee", "numbered")):
                extracted["cite"] = "num"
            elif any(k in full_text.lower() for k in ("apa", "harvard", "author-year")):
                extracted["cite"] = "ay"
            extracted["is_docx_base"] = True
            return extracted
        except Exception:
            pass

    # Fallback: parse PDF / TXT / MD university formatting guidelines
    text = ""
    if ext == ".pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(content))
            text = "\n".join((p.extract_text() or "") for p in reader.pages[:10])
        except Exception:
            text = ""
    else:
        text = content[:200_000].decode("utf-8", errors="ignore")

    low = text.lower()
    for f_opt in ALLOWED_FONTS:
        if f_opt.lower() in low:
            extracted["font"] = f_opt
            break

    pt_m = re.search(r"\b(9|10|11|12|13|14)\s*(?:pt|point)\b", low)
    if pt_m:
        extracted["size"] = int(pt_m.group(1))

    if "double-spac" in low or "double spac" in low or "2.0" in low:
        extracted["lh"] = "2"
    elif "1.5" in low:
        extracted["lh"] = "1.5"
    elif "single-spac" in low or "single spac" in low:
        extracted["lh"] = "1.15"

    m_in = re.search(r"\b(0\.5|0\.75|1(?:\.0)?|1\.25|1\.5)\s*(?:inch|in|\")\s*margin", low)
    if m_in:
        mv = _clamp_margin(float(m_in.group(1)))
        extracted["margin"] = mv
        extracted["margin_top"] = mv
        extracted["margin_bottom"] = mv
        extracted["margin_left"] = mv
        extracted["margin_right"] = mv

    if "ieee" in low or "numbered citation" in low:
        extracted["cite"] = "num"
    elif "apa" in low or "harvard" in low:
        extracted["cite"] = "ay"

    extracted["is_docx_base"] = False
    return extracted
