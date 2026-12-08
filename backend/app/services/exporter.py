import io
import math
import re
from datetime import UTC, datetime
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.image.exceptions import (
    InvalidImageStreamError,
    UnexpectedEndOfFileError,
    UnrecognizedImageError,
)
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


def _section_sequence(doc_type: str, method: str, themes: list[dict]) -> list[tuple[str, str, list[tuple[str, str]] | None]]:
    results_title = "Findings" if method == "qualitative" else "Results"
    methods_title = "Methods" if doc_type in {"research_paper", "manuscript"} else "Methodology"
    lit_themes = [(t["key"], t["title"]) for t in themes] if themes else [
        ("a", "Devices and access"),
        ("r", "Daily routine"),
        ("s", "Family and teacher support"),
    ]

    if doc_type == "proposal":
        return [
            ("title_rationale", "Title & background", None),
            ("problem_statement", "Problem statement & gap", None),
            ("objectives", "Research questions & objectives", None),
            ("lit", "Preliminary literature review", lit_themes),
            ("methods", "Proposed methodology & ethics", None),
            ("timeline", "Work plan & resources", None),
        ]
    if doc_type == "research_paper":
        return [
            ("abstract", "Abstract", None),
            ("intro", "Introduction", None),
            ("lit", "Literature review", lit_themes),
            ("methods", methods_title, None),
            ("findings", results_title, None),
            ("discussion", "Discussion", None),
            ("conclusion", "Conclusion", None),
        ]
    if doc_type == "manuscript":
        return [
            ("abstract", "Abstract", None),
            ("intro", "Introduction", None),
            ("methods", methods_title, None),
            ("findings", results_title, None),
            ("discussion", "Discussion", None),
            ("conclusion", "Conclusion", None),
            ("declarations", "Declarations", None),
            ("cover_letter", "Cover letter", None),
        ]
    # thesis
    return [
        ("abstract", "Abstract", None),
        ("acknowledgments", "Acknowledgments", None),
        ("intro", "Introduction", None),
        ("lit", "Literature review", lit_themes),
        ("framework", "Theoretical framework", None),
        ("methods", methods_title, None),
        ("findings", results_title, None),
        ("discussion", "Discussion", None),
        ("conclusion", "Conclusion and recommendations", None),
        ("appendices", "Appendices", None),
    ]


def _compute_figure_numbers(sections_seq: list, figures: list[dict], num_mode: str) -> dict[str, str]:
    sorted_figs = sorted(figures, key=lambda f: (f.get("order") or 0, f.get("id") or 0))
    counts = {"figure": 0, "table": 0, "equation": 0}
    labels: dict[str, str] = {}
    assigned_ids: set[int] = set()
    by_chap = num_mode == "chap"

    for si, (s_key, _s_title, _subs) in enumerate(sections_seq, start=1):
        if by_chap:
            counts = {"figure": 0, "table": 0, "equation": 0}
        sec_figs = [
            f
            for f in sorted_figs
            if (f.get("section_key") or "") == s_key
            or (f.get("section_key") or "").startswith(f"{s_key}.")
        ]
        for f in sec_figs:
            assigned_ids.add(id(f))
            kind = f.get("kind", "figure")
            counts[kind] = counts.get(kind, 0) + 1
            prefix = kind.capitalize()
            num_str = f"{si}.{counts[kind]}" if by_chap else str(counts[kind])
            key = f.get("ref_key") or f"o{f['id']}"
            labels[key] = f"{prefix} {num_str}"

    orphaned = [f for f in sorted_figs if id(f) not in assigned_ids]
    if orphaned:
        if by_chap:
            counts = {"figure": 0, "table": 0, "equation": 0}
        orphan_si = len(sections_seq) + 1
        for f in orphaned:
            kind = f.get("kind", "figure")
            counts[kind] = counts.get(kind, 0) + 1
            prefix = kind.capitalize()
            num_str = f"{orphan_si}.{counts[kind]}" if by_chap else str(counts[kind])
            key = f.get("ref_key") or f"o{f['id']}"
            labels[key] = f"{prefix} {num_str}"

    return labels


def _cite_order(sections_seq: list, sec_map: dict[str, str]) -> list[str]:
    order: list[str] = []
    seen: set[str] = set()
    for s_key, _s_title, subs in sections_seq:
        keys = [f"{s_key}.{sub_k}" for sub_k, _ in subs] if subs else [s_key]
        for k in keys:
            txt = sec_map.get(k, "")
            for grp in re.findall(r"\(\(([\w,\-]+)\)\)", txt):
                for cid in grp.split(","):
                    cid = cid.strip()
                    if cid and cid not in seen:
                        seen.add(cid)
                        order.append(cid)
    return order


def _format_cite(ids: list[str], ref_map: dict[str, dict], order: list[str], style: str) -> str:
    if style == "num":
        nums = [str(order.index(cid) + 1) if cid in ref_map and cid in order else "?" for cid in ids]
        return f"[{', '.join(nums)}]"
    parts = []
    for cid in ids:
        r = ref_map.get(cid)
        parts.append(f"{r['authors']}, {r['year']}" if r else "?")
    return f"({'; '.join(parts)})"


def _resolve_inline(text: str, fig_labels: dict[str, str], ref_map: dict[str, dict], order: list[str], cite_style: str) -> str:
    text = re.sub(r"\{\{(\w+)\}\}", lambda m: fig_labels.get(m.group(1), "[missing]"), text)
    text = re.sub(
        r"\(\(([\w,\-]+)\)\)",
        lambda m: _format_cite([x.strip() for x in m.group(1).split(",")], ref_map, order, cite_style),
        text,
    )
    return text


def _md_cell(val: object) -> str:
    return (
        str("" if val is None else val)
        .replace("\r\n", " ")
        .replace("\r", " ")
        .replace("\n", " ")
        .replace("|", "\\|")
    )


def export_markdown_doc(project: dict, sections: list[dict], figures: list[dict], references: list[dict]) -> str:
    tpl = project.get("template_json") or {}
    cite_style = tpl.get("cite", "ay")
    num_mode = tpl.get("num", "doc")
    themes = project.get("themes_json") or []
    seq = _section_sequence(project.get("doc_type", "thesis"), project.get("method", "qualitative"), themes)
    sec_map = {s["key"]: s.get("text_plain", "") for s in sections}
    fig_labels = _compute_figure_numbers(seq, figures, num_mode)
    fig_map = {(f.get("ref_key") or f"o{f['id']}"): f for f in figures}
    ref_map = {r["cite_key"]: r for r in references}
    order = _cite_order(seq, sec_map)

    title = tpl.get("title") or project.get("title") or "Untitled manuscript"
    lines = [f"# {title}"]
    if tpl.get("sub"):
        lines.append(f"_{tpl['sub']}_")
    if tpl.get("author"):
        lines.append(f"**Author:** {tpl['author']} · **Version:** {tpl.get('version', '1.0')}")
    lines.append("")

    for si, (s_key, s_title, subs) in enumerate(seq, start=1):
        lines.append(f"## {si}. {s_title}")
        lines.append("")
        sub_list = [(f"{s_key}.{sk}", st) for sk, st in subs] if subs else [(s_key, None)]
        for s_idx, (key, sub_title) in enumerate(sub_list, start=1):
            if sub_title:
                lines.append(f"### {si}.{s_idx} {sub_title}")
                lines.append("")
            raw = (sec_map.get(key) or "").strip()
            if not raw:
                lines.append("_Not written yet._")
                lines.append("")
                continue
            for ln in raw.splitlines():
                s_ln = ln.strip()
                if not s_ln:
                    continue
                h_m = re.match(r"^(#{1,2})\s+(.+)$", s_ln)
                b_m = re.match(r"^\[\[(\w+)\]\]$", s_ln)
                if h_m:
                    hashes = "#" * (3 + len(h_m.group(1)))
                    lines.append(f"{hashes} {h_m.group(2)}")
                elif b_m:
                    fid = b_m.group(1)
                    obj = fig_map.get(fid)
                    lab = fig_labels.get(fid, "[missing]")
                    if obj and obj.get("kind") == "equation":
                        lines.append(f"$$\n{obj.get('caption', '')}\n$$ ({lab.split(' ')[-1]})")
                    elif obj and obj.get("kind") == "table":
                        lines.append(f"**{lab}.** {obj.get('caption', '')}")
                        data = obj.get("data_json") or {}
                        cols = data.get("cols") or []
                        rows = data.get("rows") if isinstance(data.get("rows"), list) else []
                        if cols:
                            lines.append("")
                            lines.append("| " + " | ".join(_md_cell(c) for c in cols) + " |")
                            lines.append("| " + " | ".join("---" for _ in cols) + " |")
                            for row_vals in rows:
                                row_list = list(row_vals) if isinstance(row_vals, (list, tuple)) else []
                                padded = [row_list[i] if i < len(row_list) else "" for i in range(len(cols))]
                                lines.append("| " + " | ".join(_md_cell(c) for c in padded) + " |")
                    elif obj:
                        data = obj.get("data_json") or {}
                        cap = obj.get("caption", "")
                        img_name = data.get("image_filename")
                        if img_name:
                            lines.append(f"![{cap}]({img_name})")
                            lines.append("")
                            lines.append(f"**{lab}.** {cap}")
                        else:
                            lines.append(f"**{lab}.** {cap}")
                            lines.append("")
                            lines.append("_[Figure placeholder]_")
                    else:
                        lines.append("[missing object]")
                else:
                    lines.append(_resolve_inline(s_ln, fig_labels, ref_map, order, cite_style))
                lines.append("")

    if references:
        lines.append("## References")
        lines.append("")
        ordered_refs = list(references)
        if cite_style == "num":
            ordered_refs.sort(key=lambda r: order.index(r["cite_key"]) if r["cite_key"] in order else 999)
        else:
            ordered_refs.sort(key=lambda r: r["authors"].lower())
        for idx, r in enumerate(ordered_refs, start=1):
            if cite_style == "num":
                n = order.index(r["cite_key"]) + 1 if r["cite_key"] in order else idx
                lines.append(f"[{n}] {r['authors']}, \"{r['title']},\" *{r['venue']}*, {r['year']}.")
            else:
                lines.append(f"- {r['authors']} ({r['year']}). {r['title']}. *{r['venue']}*.")
    return "\n".join(lines)


def _set_cell_borders(cell, style: str, is_header: bool, is_last: bool):
    tcPr = cell._tc.get_or_add_tcPr()
    tcBorders = OxmlElement("w:tcBorders")
    sides = {}
    if style == "grid":
        for side in ("top", "left", "bottom", "right"):
            sides[side] = ("single", "4", "444444")
    elif style == "academic":
        if is_header:
            sides["top"] = ("single", "8", "1c2026")
            sides["bottom"] = ("single", "4", "1c2026")
        if is_last:
            sides["bottom"] = ("single", "8", "1c2026")
    else:  # minimal
        if is_header:
            sides["bottom"] = ("single", "4", "666666")
    for side, (val, sz, color) in sides.items():
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), val)
        el.set(qn("w:sz"), sz)
        el.set(qn("w:color"), color)
        tcBorders.append(el)
    tcPr.append(tcBorders)


MARGIN_MIN = 0.25
MARGIN_MAX = 3.0


def _parse_margin_opt(raw: object) -> float | None:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, str):
        s = raw.strip()
        if not s:
            return None
        raw = s
    try:
        val = float(raw)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    if not math.isfinite(val):
        return None
    return max(MARGIN_MIN, min(MARGIN_MAX, val))


def _parse_margin(raw: object, default: float = 1.25) -> float:
    parsed = _parse_margin_opt(raw)
    return default if parsed is None else parsed


def export_docx_bytes(project: dict, sections: list[dict], figures: list[dict], references: list[dict]) -> bytes:
    tpl = project.get("template_json") or {}
    font_name = tpl.get("font") or "Times New Roman"
    if font_name == "Newsreader":
        font_name = "Georgia"
    font_size = float(tpl.get("size") or 12)
    lh = float(tpl.get("lh") or 1.5)
    base_margin = _parse_margin(tpl.get("margin"), 1.25)
    m_top = _parse_margin(tpl.get("margin_top"), base_margin)
    m_bottom = _parse_margin(tpl.get("margin_bottom"), base_margin)
    m_left = _parse_margin(tpl.get("margin_left"), base_margin)
    m_right = _parse_margin(tpl.get("margin_right"), base_margin)
    ps = float(tpl.get("ps") or 6)
    cite_style = tpl.get("cite", "ay")
    num_mode = tpl.get("num", "doc")
    table_style = tpl.get("tb", "academic")
    themes = project.get("themes_json") or []

    custom_path = tpl.get("custom_docx_path")
    if custom_path and Path(custom_path).is_file():
        try:
            doc = Document(custom_path)
            if doc.paragraphs and any(p.text.strip() for p in doc.paragraphs):
                doc.add_page_break()
        except Exception:
            doc = Document()
    else:
        doc = Document()
    for s in doc.sections:
        s.top_margin = Inches(m_top)
        s.bottom_margin = Inches(m_bottom)
        s.left_margin = Inches(m_left)
        s.right_margin = Inches(m_right)

    normal = doc.styles["Normal"]
    normal.font.name = font_name
    normal.font.size = Pt(font_size)
    normal.paragraph_format.line_spacing = lh
    normal.paragraph_format.space_after = Pt(ps)

    # Title Block
    title = tpl.get("title") or project.get("title") or "Untitled manuscript"
    tp = doc.add_paragraph()
    tp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    tr = tp.add_run(title)
    tr.bold = True
    tr.font.name = font_name
    tr.font.size = Pt(font_size + 8)

    if tpl.get("sub"):
        sp = doc.add_paragraph()
        sp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        sr = sp.add_run(tpl["sub"])
        sr.italic = True
        sr.font.name = font_name
        sr.font.size = Pt(font_size + 2)

    if tpl.get("institution") or tpl.get("department") or tpl.get("degree"):
        inst_parts = [x for x in (tpl.get("degree"), tpl.get("department"), tpl.get("institution")) if x]
        ip = doc.add_paragraph()
        ip.alignment = WD_ALIGN_PARAGRAPH.CENTER
        ir = ip.add_run(" · ".join(inst_parts))
        ir.font.name = font_name
        ir.font.size = Pt(font_size)

    meta_p = doc.add_paragraph()
    meta_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    author = tpl.get("author") or "Author"
    version = tpl.get("version") or "1.0"
    sup_part = f" · Supervisor: {tpl['supervisor']}" if tpl.get("supervisor") else ""
    mr = meta_p.add_run(f"{author}{sup_part} · Version {version} · {datetime.now(UTC).strftime('%b %d, %Y')}")
    mr.font.name = font_name
    mr.font.size = Pt(max(9, font_size - 1))
    mr.font.color.rgb = RGBColor(0x55, 0x55, 0x55)

    seq = _section_sequence(project.get("doc_type", "thesis"), project.get("method", "qualitative"), themes)
    sec_map = {s["key"]: s.get("text_plain", "") for s in sections}
    fig_labels = _compute_figure_numbers(seq, figures, num_mode)
    fig_map = {(f.get("ref_key") or f"o{f['id']}"): f for f in figures}
    ref_map = {r["cite_key"]: r for r in references}
    order = _cite_order(seq, sec_map)

    for si, (s_key, s_title, subs) in enumerate(seq, start=1):
        h1 = doc.add_heading(f"{si}. {s_title}", level=1)
        for run in h1.runs:
            run.font.name = font_name

        sub_list = [(f"{s_key}.{sk}", st) for sk, st in subs] if subs else [(s_key, None)]
        for s_idx, (key, sub_title) in enumerate(sub_list, start=1):
            if sub_title:
                h2 = doc.add_heading(f"{si}.{s_idx} {sub_title}", level=2)
                for run in h2.runs:
                    run.font.name = font_name
            raw = (sec_map.get(key) or "").strip()
            if not raw:
                p = doc.add_paragraph("Not written yet.")
                p.runs[0].italic = True
                continue
            for ln in raw.splitlines():
                s_ln = ln.strip()
                if not s_ln:
                    continue
                h_m = re.match(r"^(#{1,2})\s+(.+)$", s_ln)
                b_m = re.match(r"^\[\[(\w+)\]\]$", s_ln)
                if h_m:
                    lvl = min(4, (3 if sub_title else 2) + len(h_m.group(1)) - 1)
                    hn = doc.add_heading(h_m.group(2), level=lvl)
                    for run in hn.runs:
                        run.font.name = font_name
                elif b_m:
                    fid = b_m.group(1)
                    obj = fig_map.get(fid)
                    lab = fig_labels.get(fid, "[missing]")
                    if not obj:
                        doc.add_paragraph("[missing object]")
                    elif obj.get("kind") == "equation":
                        ep = doc.add_paragraph()
                        ep.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        er = ep.add_run(f"{obj.get('caption', '')}    ({lab.split(' ')[-1]})")
                        er.italic = True
                    elif obj.get("kind") == "table":
                        cap_p = doc.add_paragraph()
                        cap_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        cr = cap_p.add_run(f"{lab}. {obj.get('caption', '')}")
                        cr.bold = True
                        data = obj.get("data_json") or {}
                        raw_cols = data.get("cols")
                        if not raw_cols:
                            cols = ["Group", "n", "Mean"]
                            rows = (
                                list(data["rows"])
                                if isinstance(data.get("rows"), list)
                                else [["Sample A", "12", "3.4"], ["Sample B", "12", "2.9"]]
                            )
                        else:
                            cols = list(raw_cols)
                            rows = list(data["rows"]) if isinstance(data.get("rows"), list) else []
                        tbl = doc.add_table(rows=1 + len(rows), cols=len(cols))
                        for ci, c_name in enumerate(cols):
                            cell = tbl.rows[0].cells[ci]
                            cell.text = "" if c_name is None else str(c_name)
                            if cell.paragraphs and cell.paragraphs[0].runs:
                                cell.paragraphs[0].runs[0].bold = True
                            _set_cell_borders(cell, table_style, True, len(rows) == 0)
                        for ri, row_vals in enumerate(rows):
                            vals = list(row_vals) if isinstance(row_vals, (list, tuple)) else []
                            for ci in range(len(cols)):
                                cell = tbl.rows[ri + 1].cells[ci]
                                val = vals[ci] if ci < len(vals) else ""
                                cell.text = "" if val is None else str(val)
                                _set_cell_borders(cell, table_style, False, ri == len(rows) - 1)
                    else:
                        data = obj.get("data_json") or {}
                        img_path_str = data.get("image_path")
                        img_filename = data.get("image_filename") or (
                            Path(img_path_str).name if img_path_str else ""
                        )
                        box_p = doc.add_paragraph()
                        box_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        added_pic = False
                        if img_path_str:
                            img_path = Path(img_path_str)
                            if img_path.is_file():
                                pic_width = Inches(min(5.2, max(2.0, 8.5 - m_left - m_right)))
                                try:
                                    box_p.add_run().add_picture(str(img_path), width=pic_width)
                                    added_pic = True
                                except (
                                    UnrecognizedImageError,
                                    InvalidImageStreamError,
                                    UnexpectedEndOfFileError,
                                    OSError,
                                    ValueError,
                                ):
                                    box_p.clear()
                                    box_p.add_run(f"[Figure image: {img_filename or 'image'}]")
                                    added_pic = True
                        if not added_pic:
                            if img_path_str or img_filename:
                                box_p.add_run(f"[Figure image: {img_filename or 'image'}]")
                            else:
                                box_p.add_run("[Figure placeholder]")
                        cap_p = doc.add_paragraph()
                        cap_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        cr = cap_p.add_run(f"{lab}. {obj.get('caption', '')}")
                        cr.bold = True
                else:
                    doc.add_paragraph(_resolve_inline(s_ln, fig_labels, ref_map, order, cite_style))

    if references:
        rh = doc.add_heading("References", level=1)
        for run in rh.runs:
            run.font.name = font_name
        ordered_refs = list(references)
        if cite_style == "num":
            ordered_refs.sort(key=lambda r: order.index(r["cite_key"]) if r["cite_key"] in order else 999)
        else:
            ordered_refs.sort(key=lambda r: r["authors"].lower())
        for idx, r in enumerate(ordered_refs, start=1):
            if cite_style == "num":
                n = order.index(r["cite_key"]) + 1 if r["cite_key"] in order else idx
                doc.add_paragraph(f"[{n}] {r['authors']}, \"{r['title']},\" {r['venue']}, {r['year']}.")
            else:
                doc.add_paragraph(f"{r['authors']} ({r['year']}). {r['title']}. {r['venue']}.")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
