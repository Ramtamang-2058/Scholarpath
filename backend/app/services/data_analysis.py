import base64
import csv
import io
import json
import math
import re
import statistics
import urllib.request
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook
from PIL import Image

from app.core.config import settings


def analyze_tabular_bytes(filename: str, content: bytes) -> dict:
    """Parse CSV/TSV/XLSX locally with zero LLM tokens and compute summary statistics."""
    ext = Path(filename).suffix.lower()
    headers: list[str] = []
    rows: list[list[str]] = []

    if ext in {".csv", ".tsv"}:
        delim = "\t" if ext == ".tsv" else ","
        text = content[:2_000_000].decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(text), delimiter=delim)
        all_rows = [r for r in reader if any(c.strip() for c in r)]
        if all_rows:
            headers = [c.strip() or f"Col {i+1}" for i, c in enumerate(all_rows[0])]
            rows = all_rows[1:]
    elif ext == ".xlsx":
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        if ws is not None:
            all_rows = [
                ["" if cell is None else str(cell).strip() for cell in row]
                for row in ws.iter_rows(values_only=True)
            ]
            all_rows = [r for r in all_rows if any(c for c in r)]
            if all_rows:
                headers = [c or f"Col {i+1}" for i, c in enumerate(all_rows[0])]
                rows = all_rows[1:]
    else:
        raise ValueError("Unsupported tabular file type")

    if not headers:
        return {
            "kind": "tabular",
            "filename": filename,
            "row_count": 0,
            "columns": [],
            "summary_table": {"cols": ["Metric", "Value"], "rows": [["Rows", "0"]]},
            "compact_summary": f"{filename}: empty dataset (0 rows).",
        }

    col_summaries = []
    summary_rows: list[list[str]] = []
    for ci, col_name in enumerate(headers):
        raw_vals = [r[ci].strip() if ci < len(r) else "" for r in rows]
        non_empty = [v for v in raw_vals if v != ""]
        nums: list[float] = []
        for v in non_empty:
            try:
                num = float(v.replace(",", ""))
                if math.isfinite(num):
                    nums.append(num)
            except ValueError:
                pass

        if len(nums) >= max(2, int(len(non_empty) * 0.6)):
            mean_v = statistics.mean(nums)
            med_v = statistics.median(nums)
            sd_v = statistics.stdev(nums) if len(nums) > 1 else 0.0
            col_summaries.append({
                "name": col_name,
                "type": "numeric",
                "n": len(nums),
                "mean": round(mean_v, 2),
                "median": round(med_v, 2),
                "min": round(min(nums), 2),
                "max": round(max(nums), 2),
                "sd": round(sd_v, 2),
            })
            summary_rows.append([
                col_name,
                str(len(nums)),
                f"{mean_v:.2f} (SD {sd_v:.2f})",
                f"{min(nums):.2f} – {max(nums):.2f}",
            ])
        else:
            counts = Counter(non_empty).most_common(3)
            top_str = ", ".join(f"{k} ({v})" for k, v in counts) or "—"
            col_summaries.append({
                "name": col_name,
                "type": "categorical",
                "n": len(non_empty),
                "top_categories": [{"value": k, "count": v} for k, v in counts],
            })
            summary_rows.append([col_name, str(len(non_empty)), f"Top: {top_str}", f"{len(set(non_empty))} unique"])

    compact = (
        f"Dataset {filename} (N={len(rows)} rows, {len(headers)} columns): "
        + "; ".join(
            f"{c['name']}: mean={c['mean']} (SD={c['sd']})" if c["type"] == "numeric"
            else f"{c['name']}: n={c['n']}"
            for c in col_summaries[:5]
        )
    )

    return {
        "kind": "tabular",
        "filename": filename,
        "row_count": len(rows),
        "columns": col_summaries,
        "summary_table": {
            "cols": ["Variable", "n", "Mean (SD) / Top", "Range / Unique"],
            "rows": summary_rows[:12],
        },
        "compact_summary": compact,
    }


def analyze_qualitative_lines(filename: str, lines: list[str], topic: str = "") -> dict:
    """Run local zero-token thematic frequency coding on qualitative transcripts or notes."""
    text = " ".join(lines).lower()
    words = re.findall(r"[a-zA-Z]{4,}", text)
    stop = {
        "that", "with", "from", "this", "they", "have", "were", "when", "what",
        "about", "which", "their", "there", "because", "students", "study", "interview",
        "would", "could", "should", "where", "being", "other", "more", "some", "also",
    }
    filtered = [w for w in words if w not in stop]
    top_terms = Counter(filtered).most_common(8)

    table_rows = [[term.capitalize(), str(cnt)] for term, cnt in top_terms[:6]]
    quotes = [ln for ln in lines if len(ln) >= 35][:4]

    compact = (
        f"Qualitative source {filename} ({len(lines)} lines): top coded motifs — "
        + ", ".join(f"{t} ({c}x)" for t, c in top_terms[:5])
    )
    return {
        "kind": "qualitative",
        "filename": filename,
        "line_count": len(lines),
        "top_themes": [{"term": t, "count": c} for t, c in top_terms],
        "illustrative_lines": quotes,
        "summary_table": {"cols": ["Theme / Motif", "Mentions"], "rows": table_rows or [["No motifs", "0"]]},
        "compact_summary": compact,
    }


def scan_image_document(filename: str, mime: str, content: bytes) -> dict:
    """Inspect an image/chart/scan locally with Pillow and optionally run Vision OCR when API key is set."""
    width, height, fmt = 0, 0, Path(filename).suffix.lstrip(".").upper() or "IMAGE"
    try:
        with Image.open(io.BytesIO(content)) as img:
            width, height = img.size
            fmt = img.format or fmt
    except Exception:
        pass

    extracted_lines: list[str] = [
        f"Scanned visual asset: {filename} ({fmt}, {width}x{height} px).",
    ]
    vision_used = False

    if settings.openai_api_key and width > 0:
        try:
            b64 = base64.b64encode(content[:4_000_000]).decode("ascii")
            body = json.dumps({
                "model": settings.ai_model,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": (
                                    "Extract readable text, chart axes/values, or key experimental observations "
                                    "from this research image as short numbered plain-text lines. Be concise."
                                ),
                            },
                            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                        ],
                    }
                ],
                "max_tokens": 350,
            }).encode()
            req = urllib.request.Request(
                settings.openai_base_url.rstrip("/") + "/chat/completions",
                data=body,
                headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode())
            text = data["choices"][0]["message"]["content"]
            parsed_lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
            if parsed_lines:
                extracted_lines.extend(parsed_lines[:30])
                vision_used = True
        except Exception:
            pass

    if not vision_used:
        extracted_lines.append(
            "Local metadata indexed (dimensions & format). Add caption or key values in Data/Figures or configure OPENAI_API_KEY for full Vision OCR."
        )

    return {
        "filename": filename,
        "format": fmt,
        "width": width,
        "height": height,
        "vision_used": vision_used,
        "lines": extracted_lines,
        "compact_summary": f"Image {filename} ({fmt} {width}x{height}): " + extracted_lines[-1][:140],
    }
