import ast
import base64
import csv
import io
import json
import math
import operator
import re
import statistics
import urllib.request
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook
from PIL import Image, ImageDraw, ImageFont

from app.core.config import settings


def _load_tabular_raw(filename: str, content: bytes) -> tuple[list[str], list[list[str]], int]:
    ext = Path(filename).suffix.lower()
    headers: list[str] = []
    raw_rows: list[list[str]] = []

    if ext in {".csv", ".tsv"}:
        delim = "\t" if ext == ".tsv" else ","
        text = content[:2_000_000].decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(text), delimiter=delim)
        all_rows = list(reader)
        if all_rows:
            headers = [c.strip() or f"Col {i+1}" for i, c in enumerate(all_rows[0])]
            raw_rows = all_rows[1:]
    elif ext == ".xlsx":
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        if ws is not None:
            all_rows = [
                ["" if cell is None else str(cell).strip() for cell in row]
                for row in ws.iter_rows(values_only=True)
            ]
            if all_rows:
                headers = [c or f"Col {i+1}" for i, c in enumerate(all_rows[0])]
                raw_rows = all_rows[1:]
    else:
        raise ValueError("Unsupported tabular file type")

    cleaned_rows: list[list[str]] = []
    empty_removed = 0
    for r in raw_rows:
        trimmed = [c.strip() if isinstance(c, str) else str(c).strip() for c in r]
        if not any(trimmed):
            empty_removed += 1
            continue
        cleaned_rows.append(trimmed)
    return headers, cleaned_rows, empty_removed


def _pearson_r(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3 or len(xs) != len(ys):
        return None
    mx = statistics.mean(xs)
    my = statistics.mean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den_x = math.sqrt(sum((x - mx) ** 2 for x in xs))
    den_y = math.sqrt(sum((y - my) ** 2 for y in ys))
    if den_x == 0 or den_y == 0:
        return None
    return round(num / (den_x * den_y), 3)


META_COL_NAMES = {"responseid", "submittedat", "respondent", "id", "timestamp", "created_at"}


def _clean_var_rows(
    headers: list[str],
    rows: list[list[str]],
    exclude_meta: bool = True,
) -> tuple[list[dict], list[list[str]], dict[str, list[tuple[int, float]]], list[dict], int, list[str]]:
    col_summaries: list[dict] = []
    summary_rows: list[list[str]] = []
    numeric_vectors: dict[str, list[tuple[int, float]]] = {}
    chart_candidates: list[dict] = []
    missing_cells = 0
    skipped_meta: list[str] = []

    for ci, col_name in enumerate(headers):
        norm = re.sub(r"[\s_-]+", "", col_name.lower())
        if exclude_meta and norm in META_COL_NAMES:
            skipped_meta.append(col_name)
            continue

        raw_vals = [r[ci].strip() if ci < len(r) else "" for r in rows]
        missing_cells += sum(1 for v in raw_vals if v == "" or v.lower() in {"na", "n/a", "null", "nan"})
        non_empty = [v for v in raw_vals if v != "" and v.lower() not in {"na", "n/a", "null", "nan"}]
        nums: list[tuple[int, float]] = []
        for ri, v in enumerate(raw_vals):
            if v == "" or v.lower() in {"na", "n/a", "null", "nan"}:
                continue
            try:
                num = float(v.replace(",", ""))
                if math.isfinite(num):
                    nums.append((ri, num))
            except ValueError:
                pass

        if len(nums) >= max(2, int(len(non_empty) * 0.6)) and non_empty:
            vals = [x[1] for x in nums]
            mean_v = statistics.mean(vals)
            med_v = statistics.median(vals)
            sd_v = statistics.stdev(vals) if len(vals) > 1 else 0.0
            numeric_vectors[col_name] = nums

            # Distribution useful for Likert / discrete scales
            dist_items: list[dict] = []
            unique_vals = sorted(set(vals))
            if len(unique_vals) <= 10:
                val_counts = Counter(vals)
                for uv in unique_vals:
                    lbl = str(int(uv)) if float(uv).is_integer() else str(round(uv, 2))
                    cnt = val_counts[uv]
                    dist_items.append({
                        "label": lbl,
                        "count": cnt,
                        "pct": round(cnt / max(1, len(vals)) * 100, 1),
                    })

            col_summaries.append({
                "name": col_name,
                "type": "numeric",
                "n": len(vals),
                "mean": round(mean_v, 2),
                "median": round(med_v, 2),
                "min": round(min(vals), 2),
                "max": round(max(vals), 2),
                "sd": round(sd_v, 2),
                "distribution": dist_items,
            })
            summary_rows.append([
                col_name,
                str(len(vals)),
                f"{mean_v:.2f} (SD {sd_v:.2f})",
                f"{min(vals):g} – {max(vals):g}",
            ])
        else:
            # Split multi-select semicolon values when present (e.g. checkbox responses)
            has_multi = any("; " in v for v in non_empty)
            tokens: list[str] = []
            for v in non_empty:
                if has_multi:
                    tokens.extend(part.strip() for part in v.split(";") if part.strip())
                else:
                    tokens.append(v)

            is_open_text = len(non_empty) >= 2 and (sum(len(v) for v in non_empty) / len(non_empty)) > 48 and not has_multi
            counts = Counter(tokens).most_common(6)
            denom = max(1, len(non_empty))
            dist_items = [
                {"label": k, "count": v, "pct": round(v / denom * 100, 1)}
                for k, v in counts
            ]
            top_str = ", ".join(f"{k} ({v})" for k, v in counts[:3]) or "—"
            col_summaries.append({
                "name": col_name,
                "type": "open_text" if is_open_text else ("checkboxes" if has_multi else "categorical"),
                "n": len(non_empty),
                "top_categories": [{"value": k, "count": v, "pct": round(v / denom * 100, 1)} for k, v in counts],
                "distribution": dist_items if not is_open_text else [],
            })
            summary_rows.append([
                col_name,
                str(len(non_empty)),
                "Open-ended responses" if is_open_text else f"Top: {top_str}",
                f"{len(set(tokens))} unique",
            ])

    return col_summaries, summary_rows, numeric_vectors, chart_candidates, missing_cells, skipped_meta


def _build_group_comparisons(
    headers: list[str],
    rows: list[list[str]],
    col_summaries: list[dict],
    max_pairs: int = 4,
) -> tuple[list[dict], list[dict]]:
    cat_cols = [
        c for c in col_summaries
        if c["type"] == "categorical" and 2 <= len(c.get("top_categories") or []) <= 6
    ]
    num_cols = [c["name"] for c in col_summaries if c["type"] == "numeric"]
    comparisons: list[dict] = []
    charts: list[dict] = []

    for gcol in cat_cols[:2]:
        gi = headers.index(gcol["name"])
        for vcol in num_cols[:2]:
            vi = headers.index(vcol)
            grouped: dict[str, list[float]] = {}
            for r in rows:
                gval = r[gi].strip() if gi < len(r) else ""
                raw_n = r[vi].strip() if vi < len(r) else ""
                if not gval or not raw_n:
                    continue
                try:
                    grouped.setdefault(gval, []).append(float(raw_n.replace(",", "")))
                except ValueError:
                    pass
            if len(grouped) >= 2:
                groups_out = []
                for gname, vals in list(grouped.items())[:6]:
                    groups_out.append({
                        "group": gname,
                        "n": len(vals),
                        "mean": round(statistics.mean(vals), 2),
                        "sd": round(statistics.stdev(vals), 2) if len(vals) > 1 else 0.0,
                    })
                comparisons.append({"group_col": gcol["name"], "value_col": vcol, "groups": groups_out})
                charts.append({
                    "title": f"Mean {vcol} by {gcol['name']}",
                    "labels": [g["group"] for g in groups_out],
                    "values": [g["mean"] for g in groups_out],
                })
                if len(comparisons) >= max_pairs:
                    return comparisons, charts
    return comparisons, charts


def analyze_tabular_bytes(filename: str, content: bytes) -> dict:
    """Parse CSV/TSV/XLSX locally with zero LLM tokens: cleanup, descriptive stats, subgroup means, and Pearson r."""
    headers, rows, empty_removed = _load_tabular_raw(filename, content)

    if not headers:
        return {
            "kind": "tabular",
            "filename": filename,
            "row_count": 0,
            "empty_rows_removed": empty_removed,
            "missing_cells": 0,
            "columns": [],
            "correlations": [],
            "chart_candidates": [],
            "group_comparisons": [],
            "preview": {"cols": [], "rows": []},
            "summary_table": {"cols": ["Metric", "Value"], "rows": [["Rows", "0"]]},
            "compact_summary": f"{filename}: empty dataset (0 rows).",
        }

    # Only exclude metadata columns automatically if real research columns also exist
    non_meta_headers = [h for h in headers if re.sub(r"[\s_-]+", "", h.lower()) not in META_COL_NAMES]
    exclude_meta = len(non_meta_headers) > 0
    col_summaries, summary_rows, numeric_vectors, chart_candidates, missing_cells, skipped_meta = _clean_var_rows(
        headers, rows, exclude_meta=exclude_meta
    )

    # Compute Pearson correlations between numeric research columns (SPSS-style pairs)
    correlations: list[dict] = []
    num_cols = list(numeric_vectors.keys())
    for i in range(len(num_cols)):
        for j in range(i + 1, len(num_cols)):
            c1, c2 = num_cols[i], num_cols[j]
            m1 = dict(numeric_vectors[c1])
            m2 = dict(numeric_vectors[c2])
            shared = sorted(set(m1.keys()) & set(m2.keys()))
            r_val = _pearson_r([m1[k] for k in shared], [m2[k] for k in shared])
            if r_val is not None:
                correlations.append({"x": c1, "y": c2, "r": r_val, "n": len(shared)})

    group_comparisons, comp_charts = _build_group_comparisons(headers, rows, col_summaries)
    chart_candidates.extend(comp_charts)

    # Per-variable distribution charts
    for c in col_summaries:
        dist = c.get("distribution") or []
        if len(dist) >= 2:
            chart_candidates.append({
                "title": f"Distribution: {c['name'][:44]}",
                "labels": [d["label"] for d in dist[:8]],
                "values": [d["count"] for d in dist[:8]],
            })
    if not chart_candidates and num_cols:
        chart_candidates.append({
            "title": f"Variable means in {filename}",
            "labels": [c["name"] for c in col_summaries if c["type"] == "numeric"][:8],
            "values": [c["mean"] for c in col_summaries if c["type"] == "numeric"][:8],
        })

    # Qualitative theme extraction if open-ended text columns exist
    open_texts: list[str] = []
    for c in col_summaries:
        if c["type"] == "open_text":
            ci = headers.index(c["name"])
            open_texts.extend(r[ci].strip() for r in rows if ci < len(r) and r[ci].strip())
    qual_extra: dict = {}
    if open_texts:
        qual = analyze_qualitative_lines(filename, open_texts)
        qual_extra = {
            "top_themes": qual.get("top_themes") or [],
            "knowledge_links": qual.get("knowledge_links") or [],
            "illustrative_lines": qual.get("illustrative_lines") or [],
        }

    corr_note = (
        "; correlations: " + ", ".join(f"{c['x']}~{c['y']} (r={c['r']})" for c in correlations[:3])
        if correlations
        else ""
    )
    compact = (
        f"Dataset {filename} (N={len(rows)} clean rows, {missing_cells} missing cells): "
        + "; ".join(
            f"{c['name']}: mean={c['mean']} (SD={c['sd']})" if c["type"] == "numeric"
            else f"{c['name']}: n={c['n']}"
            for c in col_summaries[:4]
        )
        + corr_note
    )

    return {
        "kind": "tabular",
        "filename": filename,
        "row_count": len(rows),
        "empty_rows_removed": empty_removed,
        "missing_cells": missing_cells,
        "meta_columns_skipped": skipped_meta,
        "columns": col_summaries,
        "correlations": correlations,
        "group_comparisons": group_comparisons,
        "chart_candidates": chart_candidates[:10],
        "preview": {"cols": headers, "rows": [r[:len(headers)] + [""] * max(0, len(headers) - len(r)) for r in rows[:25]]},
        "summary_table": {
            "cols": ["Variable", "n", "Mean (SD) / Top", "Range / Unique"],
            "rows": summary_rows[:16],
        },
        "compact_summary": compact,
        **qual_extra,
    }


def analyze_survey_responses(filename: str, survey_title: str, questions: list[dict], responses: list[dict], csv_bytes: bytes) -> dict:
    """Produce specialized quantitative + qualitative survey response analytics alongside tabular metrics."""
    base = analyze_tabular_bytes(filename, csv_bytes)
    open_answers: list[str] = []
    for q in questions:
        if q.get("type") in {"paragraph", "short_text"}:
            qid = q.get("id")
            for r in responses:
                val = (r.get("answers") or {}).get(qid)
                if isinstance(val, str) and len(val.strip()) >= 8:
                    # Ignore pure numeric short answers in qualitative theme extraction
                    try:
                        float(val.strip())
                    except ValueError:
                        open_answers.append(val.strip())

    if open_answers and not base.get("knowledge_links"):
        qual = analyze_qualitative_lines(f"{survey_title} (open-ended)", open_answers)
        base["top_themes"] = qual.get("top_themes") or []
        base["knowledge_links"] = qual.get("knowledge_links") or []
        base["illustrative_lines"] = qual.get("illustrative_lines") or []

    return base


def drop_columns_from_tabular_bytes(filename: str, content: bytes, drop_columns: list[str]) -> tuple[str, bytes]:
    """Return updated CSV bytes for a working copy with specified columns removed."""
    headers, rows, _ = _load_tabular_raw(filename, content)
    drop_set = {c.strip() for c in drop_columns if c.strip()}
    keep_idx = [i for i, h in enumerate(headers) if h not in drop_set]
    if not keep_idx:
        raise ValueError("Cannot remove every column from the working copy")

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([headers[i] for i in keep_idx])
    for r in rows:
        writer.writerow([r[i] if i < len(r) else "" for i in keep_idx])

    stem = Path(filename).stem
    return f"{stem}.csv", buf.getvalue().encode("utf-8")


_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
}


def evaluate_dataset_formula(filename: str, content: bytes, expression: str) -> dict:
    """Safely evaluate Excel/SPSS-like formulas (e.g., mean(Score) / mean(Hours)) over tabular columns."""
    headers, rows, _ = _load_tabular_raw(filename, content)
    col_nums: dict[str, list[float]] = {}
    for ci, name in enumerate(headers):
        vals = []
        for r in rows:
            if ci < len(r) and r[ci].strip():
                try:
                    vals.append(float(r[ci].strip().replace(",", "")))
                except ValueError:
                    pass
        if vals:
            col_nums[name.lower()] = vals

    def _agg(fn: str, col_arg: str) -> float:
        key = col_arg.strip().strip("\"'").lower()
        if key not in col_nums:
            raise ValueError(f"Numeric column '{col_arg}' not found")
        arr = col_nums[key]
        if fn == "mean":
            return statistics.mean(arr)
        if fn == "sum":
            return sum(arr)
        if fn == "min":
            return min(arr)
        if fn == "max":
            return max(arr)
        if fn in {"sd", "stdev"}:
            return statistics.stdev(arr) if len(arr) > 1 else 0.0
        if fn == "median":
            return statistics.median(arr)
        if fn == "count":
            return float(len(arr))
        raise ValueError(f"Unsupported function '{fn}'")

    # Replace mean("ColName"), mean([ColName]), or mean(ColName) calls safely even if headers contain parentheses
    expr_sub = expression.strip()
    fn_pat = re.compile(
        r'\b(mean|sum|min|max|sd|stdev|median|count)\(\s*(?:"([^"]+)"|\'([^\']+)\'|\[([^\]]+)\]|([^()]+?))\s*\)',
        re.IGNORECASE,
    )

    def _replace_call(m: re.Match) -> str:
        col_arg = next((g for g in m.groups()[1:] if g is not None), "")
        return str(_agg(m.group(1).lower(), col_arg))

    expr_sub = fn_pat.sub(_replace_call, expr_sub)

    node = ast.parse(expr_sub, mode="eval").body

    def _eval_node(n):
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return float(n.value)
        if isinstance(n, ast.UnaryOp) and type(n.op) in _SAFE_OPS:
            return _SAFE_OPS[type(n.op)](_eval_node(n.operand))
        if isinstance(n, ast.BinOp) and type(n.op) in _SAFE_OPS:
            right = _eval_node(n.right)
            if isinstance(n.op, ast.Div) and right == 0:
                raise ValueError("Division by zero")
            return _SAFE_OPS[type(n.op)](_eval_node(n.left), right)
        raise ValueError("Only numeric constants, +, -, *, /, ^, and column functions (mean, sum, sd, min, max, median, count) are allowed")

    result = round(_eval_node(node), 4)
    return {"expression": expression, "result": result}


def generate_bar_chart_png(title: str, labels: list[str], values: list[float]) -> bytes:
    """Render a clean, editorial publication-style bar chart PNG with Pillow."""
    w, h = 760, 440
    img = Image.new("RGB", (w, h), color=(251, 251, 250))
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    # Title
    draw.text((48, 24), (title or "Chart")[:70], fill=(28, 32, 38), font=font)

    plot_x0, plot_y0 = 72, 68
    plot_x1, plot_y1 = w - 40, h - 78
    draw.line([(plot_x0, plot_y0), (plot_x0, plot_y1)], fill=(95, 101, 112), width=2)
    draw.line([(plot_x0, plot_y1), (plot_x1, plot_y1)], fill=(95, 101, 112), width=2)

    safe_vals = [float(v) for v in values[:10]] or [1.0]
    safe_labs = [str(lb)[:14] for lb in labels[:10]] or ["Item"]
    max_v = max(max(safe_vals), 1e-6) * 1.15
    min_v = min(0.0, min(safe_vals))
    span = max(max_v - min_v, 1e-6)

    # Gridlines
    for gi in range(1, 5):
        gy = int(plot_y1 - (plot_y1 - plot_y0) * (gi / 4))
        draw.line([(plot_x0, gy), (plot_x1, gy)], fill=(227, 228, 225), width=1)
        tick_val = min_v + span * (gi / 4)
        draw.text((16, gy - 6), f"{tick_val:.1f}", fill=(95, 101, 112), font=font)

    count = len(safe_vals)
    slot = (plot_x1 - plot_x0) / max(1, count)
    bar_w = max(18, min(72, int(slot * 0.56)))

    for idx, (lab, val) in enumerate(zip(safe_labs, safe_vals)):
        cx = int(plot_x0 + slot * (idx + 0.5))
        bx0 = cx - bar_w // 2
        bx1 = cx + bar_w // 2
        by = int(plot_y1 - ((val - min_v) / span) * (plot_y1 - plot_y0))
        draw.rectangle([(bx0, by), (bx1, plot_y1 - 1)], fill=(43, 58, 140))
        draw.text((bx0, max(plot_y0, by - 14)), f"{val:g}", fill=(28, 32, 38), font=font)
        draw.text((bx0, plot_y1 + 10), lab, fill=(28, 32, 38), font=font)

    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def analyze_qualitative_lines(filename: str, lines: list[str], topic: str = "") -> dict:
    """Run local zero-token thematic frequency coding & co-occurrence knowledge map on qualitative transcripts."""
    text = " ".join(lines).lower()
    words = re.findall(r"[a-zA-Z]{4,}", text)
    stop = {
        "that", "with", "from", "this", "they", "have", "were", "when", "what",
        "about", "which", "their", "there", "because", "students", "study", "interview",
        "would", "could", "should", "where", "being", "other", "more", "some", "also",
    }
    filtered = [w for w in words if w not in stop]
    top_terms = Counter(filtered).most_common(8)
    top_set = [t for t, _ in top_terms[:6]]

    # Build qualitative co-occurrence knowledge links
    co_counts: Counter[tuple[str, str]] = Counter()
    for ln in lines:
        ln_tokens = set(re.findall(r"[a-zA-Z]{4,}", ln.lower()))
        present = [t for t in top_set if t in ln_tokens]
        for i in range(len(present)):
            for j in range(i + 1, len(present)):
                pair = tuple(sorted((present[i], present[j])))
                co_counts[pair] += 1  # type: ignore[index]

    knowledge_links = [
        {"source": p[0].capitalize(), "target": p[1].capitalize(), "weight": cnt}
        for p, cnt in co_counts.most_common(6)
    ]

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
        "knowledge_links": knowledge_links,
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
