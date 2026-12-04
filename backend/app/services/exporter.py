import io
import re
from datetime import UTC, datetime

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


def _section_sequence(doc_type: str, method: str, themes: list[dict]) -> list[tuple[str, str, list[tuple[str, str]] | None]]:
    results_title = "Findings" if method == "qualitative" else "Results"
    methods_title = "Methodology" if doc_type == "thesis" else "Methods"
    lit_themes = [(t["key"], t["title"]) for t in themes] if themes else [
        ("a", "Devices and access"),
        ("r", "Daily routine"),
        ("s", "Family and teacher support"),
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
    counts = {"figure": 0, "table": 0, "equation": 0}
    labels: dict[str, str] = {}
    by_chap = num_mode == "chap"
    for si, (s_key, _s_title, _subs) in enumerate(sections_seq, start=1):
        if by_chap:
            counts = {"figure": 0, "table": 0, "equation": 0}
        sec_figs = [f for f in figures if f.get("section_key") == s_key]
        for f in sec_figs:
            kind = f.get("kind", "figure")
            counts[kind] = counts.get(kind, 0) + 1
            prefix = kind.capitalize()
            num_str = f"{si}.{counts[kind]}" if by_chap else str(counts[kind])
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
                    elif obj:
                        lines.append(f"**{lab}.** {obj.get('caption', '')}")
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


def export_docx_bytes(project: dict, sections: list[dict], figures: list[dict], references: list[dict]) -> bytes:
    tpl = project.get("template_json") or {}
    font_name = tpl.get("font") or "Times New Roman"
    if font_name == "Newsreader":
        font_name = "Georgia"
    font_size = float(tpl.get("size") or 12)
    lh = float(tpl.get("lh") or 1.5)
    margin = float(tpl.get("margin") or 1.25)
    ps = float(tpl.get("ps") or 6)
    cite_style = tpl.get("cite", "ay")
    num_mode = tpl.get("num", "doc")
    table_style = tpl.get("tb", "academic")
    themes = project.get("themes_json") or []

    doc = Document()
    for s in doc.sections:
        s.top_margin = Inches(margin)
        s.bottom_margin = Inches(margin)
        s.left_margin = Inches(margin)
        s.right_margin = Inches(margin)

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

    meta_p = doc.add_paragraph()
    meta_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    author = tpl.get("author") or "Author"
    version = tpl.get("version") or "1.0"
    mr = meta_p.add_run(f"{author} · Version {version} · {datetime.now(UTC).strftime('%b %d, %Y')}")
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
                        cols = data.get("cols") or ["Group", "n", "Mean"]
                        rows = data.get("rows") or [["Sample A", "12", "3.4"], ["Sample B", "12", "2.9"]]
                        tbl = doc.add_table(rows=1 + len(rows), cols=len(cols))
                        for ci, c_name in enumerate(cols):
                            cell = tbl.rows[0].cells[ci]
                            cell.text = str(c_name)
                            if cell.paragraphs and cell.paragraphs[0].runs:
                                cell.paragraphs[0].runs[0].bold = True
                            _set_cell_borders(cell, table_style, True, len(rows) == 0)
                        for ri, row_vals in enumerate(rows):
                            for ci in range(len(cols)):
                                cell = tbl.rows[ri + 1].cells[ci]
                                cell.text = str(row_vals[ci] if ci < len(row_vals) else "")
                                _set_cell_borders(cell, table_style, False, ri == len(rows) - 1)
                    else:
                        box_p = doc.add_paragraph()
                        box_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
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
