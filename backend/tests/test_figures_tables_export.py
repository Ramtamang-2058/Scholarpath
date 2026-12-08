import io
import json
import struct
import zipfile
import zlib
from pathlib import Path

from docx import Document
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.session import SessionLocal
from app.main import app
from app.models.entities import Figure
from app.services.exporter import (
    _compute_figure_numbers,
    _section_sequence,
    export_docx_bytes,
    export_markdown_doc,
)


def _make_png_bytes(width: int = 2, height: int = 2) -> bytes:
    """Create a minimal valid RGBA PNG byte string."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x11\x22\x33\xff" * width for _ in range(height))
    idat = zlib.compress(raw)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Test Researcher", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_project(client: TestClient, headers: dict[str, str], doc_type: str = "thesis") -> int:
    r = client.post(
        "/api/projects",
        headers=headers,
        json={"title": "Figures & Tables Test Project", "topic": "Testing", "doc_type": doc_type, "method": "qualitative"},
    )
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_figure_create_stripping_semantic_ref_and_put_preservation(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    client = TestClient(app)
    headers = _auth_headers(client, "fig_strip_put@paperwise.edu")
    pid = _create_project(client, headers)

    # Invalid kind -> 400
    bad = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "diagram", "section_key": "findings", "caption": "Invalid"},
    )
    assert bad.status_code == 400

    # Create figure with injected IMAGE_KEYS and clear_image -> stripped
    r1 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={
            "kind": "figure",
            "section_key": "findings",
            "caption": "First figure",
            "data_json": {
                "image_path": "/etc/passwd",
                "image_filename": "evil.png",
                "image_mime": "image/png",
                "image_updated_at": 999,
                "clear_image": True,
                "note": "keep-me",
            },
        },
    )
    assert r1.status_code == 200, r1.text
    f1 = r1.json()
    assert f1["ref_key"] == "f1"
    assert f1["order"] == 1
    assert f1["has_image"] is False
    assert f1["image_url"] is None
    assert f1["data_json"] == {"note": "keep-me"}

    # Semantic ref_key increments by kind and fills gaps
    r2 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Second figure"},
    )
    assert r2.status_code == 200
    assert r2.json()["ref_key"] == "f2"
    assert r2.json()["order"] == 2

    t1 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "table", "section_key": "methods", "caption": "Sample table", "data_json": {"cols": ["A", "B"], "rows": [["1", "2"]]}},
    )
    assert t1.status_code == 200
    assert t1.json()["ref_key"] == "t1"

    e1 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "equation", "section_key": "intro", "caption": "E = mc^2"},
    )
    assert e1.status_code == 200
    assert e1.json()["ref_key"] == "e1"

    # Delete f1, create another figure -> reuses f1
    assert client.delete(f"/api/projects/{pid}/figures/{f1['id']}", headers=headers).status_code == 200
    f_reused = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Reused ref"},
    )
    assert f_reused.status_code == 200
    assert f_reused.json()["ref_key"] == "f1"

    # Upload PNG image to f2
    f2_id = r2.json()["id"]
    png_bytes = _make_png_bytes()
    up = client.post(
        f"/api/projects/{pid}/figures/{f2_id}/image",
        headers=headers,
        files={"file": ("chart.png", png_bytes, "text/html")},  # spoofed MIME
    )
    assert up.status_code == 200, up.text
    up_body = up.json()
    assert up_body["has_image"] is True
    assert up_body["image_url"] == f"/api/projects/{pid}/figures/{f2_id}/image"
    assert "image_path" not in up_body["data_json"]
    assert up_body["data_json"]["image_mime"] == "image/png"
    assert up_body["data_json"]["image_filename"] == "chart.png"
    assert isinstance(up_body["data_json"]["image_updated_at"], int)

    # PUT caption/data_json without clear_image preserves server image metadata
    put_res = client.put(
        f"/api/projects/{pid}/figures/{f2_id}",
        headers=headers,
        json={
            "kind": "figure",
            "section_key": "discussion",
            "caption": "Updated caption",
            "data_json": {"note": "edited", "image_path": "/etc/shadow"},
            "order": 2,
        },
    )
    assert put_res.status_code == 200, put_res.text
    put_body = put_res.json()
    assert put_body["caption"] == "Updated caption"
    assert put_body["section_key"] == "discussion"
    assert put_body["has_image"] is True
    assert put_body["image_url"] == f"/api/projects/{pid}/figures/{f2_id}/image"
    assert "image_path" not in put_body["data_json"]
    assert put_body["data_json"]["image_filename"] == "chart.png"
    assert put_body["data_json"]["note"] == "edited"

    # Image is still servable
    img_get = client.get(f"/api/projects/{pid}/figures/{f2_id}/image", headers=headers)
    assert img_get.status_code == 200
    assert img_get.content == png_bytes

    # PUT with clear_image=True unlinks image and clears IMAGE_KEYS
    clear_res = client.put(
        f"/api/projects/{pid}/figures/{f2_id}",
        headers=headers,
        json={
            "kind": "figure",
            "section_key": "discussion",
            "caption": "Cleared image caption",
            "data_json": {"clear_image": True, "note": "still-here"},
            "order": 2,
        },
    )
    assert clear_res.status_code == 200
    clear_body = clear_res.json()
    assert clear_body["has_image"] is False
    assert clear_body["image_url"] is None
    assert clear_body["data_json"] == {"note": "still-here"}
    assert client.get(f"/api/projects/{pid}/figures/{f2_id}/image", headers=headers).status_code == 404


def test_figure_image_upload_serve_replace_delete_and_security(tmp_path, monkeypatch):
    upload_root = tmp_path / "uploads"
    monkeypatch.setattr(settings, "upload_dir", str(upload_root))

    client = TestClient(app)
    owner_headers = _auth_headers(client, "img_owner@paperwise.edu")
    other_headers = _auth_headers(client, "img_other@paperwise.edu")
    pid = _create_project(client, owner_headers)

    fig = client.post(
        f"/api/projects/{pid}/figures",
        headers=owner_headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Security test"},
    ).json()
    fid = fig["id"]

    # Reject bad extension, empty file, > 10MB
    assert (
        client.post(
            f"/api/projects/{pid}/figures/{fid}/image",
            headers=owner_headers,
            files={"file": ("script.exe", b"MZ", "application/octet-stream")},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/projects/{pid}/figures/{fid}/image",
            headers=owner_headers,
            files={"file": ("empty.png", b"", "image/png")},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/projects/{pid}/figures/{fid}/image",
            headers=owner_headers,
            files={"file": ("huge.png", b"a" * (10 * 1024 * 1024 + 1), "image/png")},
        ).status_code
        == 413
    )

    # Path traversal filename is safely placed inside upload_dir/pid/figures
    png_bytes = _make_png_bytes()
    up1 = client.post(
        f"/api/projects/{pid}/figures/{fid}/image",
        headers=owner_headers,
        files={"file": ("../../evil_name.png", png_bytes, "image/png")},
    )
    assert up1.status_code == 200, up1.text
    saved_files = list((upload_root / str(pid) / "figures").glob("*.png"))
    assert len(saved_files) == 1
    first_disk_file = saved_files[0]

    # Auth & ownership checks on GET image
    assert client.get(f"/api/projects/{pid}/figures/{fid}/image").status_code == 401
    assert client.get(f"/api/projects/{pid}/figures/{fid}/image", headers=other_headers).status_code == 404

    res_png = client.get(f"/api/projects/{pid}/figures/{fid}/image", headers=owner_headers)
    assert res_png.status_code == 200
    assert res_png.content == png_bytes
    assert res_png.headers["content-type"] == "image/png"
    assert res_png.headers["cache-control"] == "private, max-age=300"
    assert res_png.headers["x-content-type-options"] == "nosniff"
    assert "content-disposition" not in res_png.headers

    # Replace with SVG -> old PNG unlinked, SVG served with CSP + attachment
    svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'
    up2 = client.post(
        f"/api/projects/{pid}/figures/{fid}/image",
        headers=owner_headers,
        files={"file": ("vector diagram.svg", svg_bytes, "image/svg+xml")},
    )
    assert up2.status_code == 200, up2.text
    assert not first_disk_file.exists()

    res_svg = client.get(f"/api/projects/{pid}/figures/{fid}/image", headers=owner_headers)
    assert res_svg.status_code == 200
    assert res_svg.content == svg_bytes
    assert res_svg.headers["content-type"].startswith("image/svg+xml")
    assert res_svg.headers["x-content-type-options"] == "nosniff"
    assert res_svg.headers["content-security-policy"] == "default-src 'none'; style-src 'unsafe-inline'"
    assert res_svg.headers["content-disposition"].startswith("attachment; filename=")

    svg_files = list((upload_root / str(pid) / "figures").glob("*.svg"))
    assert len(svg_files) == 1

    # DELETE image unlinks file
    del_img = client.delete(f"/api/projects/{pid}/figures/{fid}/image", headers=owner_headers)
    assert del_img.status_code == 200
    assert del_img.json()["has_image"] is False
    assert del_img.json()["image_url"] is None
    assert not svg_files[0].exists()

    # Path traversal protection if DB image_path points outside upload_dir
    outside_file = tmp_path / "secret_outside.png"
    outside_file.write_bytes(png_bytes)
    with SessionLocal() as db:
        row = db.get(Figure, fid)
        assert row is not None
        row.data_json = json.dumps({"image_path": str(outside_file), "image_filename": "secret.png"})
        db.commit()

    assert client.get(f"/api/projects/{pid}/figures/{fid}/image", headers=owner_headers).status_code == 404
    assert client.delete(f"/api/projects/{pid}/figures/{fid}", headers=owner_headers).status_code == 200
    assert outside_file.exists()


def test_atomic_reorder_and_table_caption_editing(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    client = TestClient(app)
    headers = _auth_headers(client, "reorder_table@paperwise.edu")
    pid = _create_project(client, headers)

    f1 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Fig A"},
    ).json()
    f2 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Fig B"},
    ).json()
    t1 = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={
            "kind": "table",
            "section_key": "findings",
            "caption": "Table Initial",
            "data_json": {"cols": ["Metric", "Score"], "rows": [["Accuracy", "0.91"]]},
        },
    ).json()

    # Force equal order in DB to verify atomic reorder resolves ties cleanly
    with SessionLocal() as db:
        for fid in (f1["id"], f2["id"], t1["id"]):
            row = db.get(Figure, fid)
            assert row is not None
            row.order = 0
        db.commit()

    # Partial ordered_ids: [f2, f1] -> t1 appends as #3
    reordered = client.post(
        f"/api/projects/{pid}/figures/reorder",
        headers=headers,
        json={"ordered_ids": [f2["id"], f1["id"]]},
    )
    assert reordered.status_code == 200, reordered.text
    items = reordered.json()
    assert [x["id"] for x in items] == [f2["id"], f1["id"], t1["id"]]
    assert [x["order"] for x in items] == [1, 2, 3]

    # Edit table caption and cells
    t_upd = client.put(
        f"/api/projects/{pid}/figures/{t1['id']}",
        headers=headers,
        json={
            "kind": "table",
            "section_key": "discussion",
            "caption": "Table Updated",
            "data_json": {"cols": ["Metric", "Score", "Notes"], "rows": [["F1", "0.89", ""], ["Recall", "0.94", "High"]]},
            "order": 3,
        },
    )
    assert t_upd.status_code == 200
    detail = client.get(f"/api/projects/{pid}", headers=headers).json()
    assert [x["id"] for x in detail["figures"]] == [f2["id"], f1["id"], t1["id"]]
    saved_t = detail["figures"][2]
    assert saved_t["caption"] == "Table Updated"
    assert saved_t["section_key"] == "discussion"
    assert saved_t["data_json"]["rows"] == [["F1", "0.89", ""], ["Recall", "0.94", "High"]]


def test_section_sequence_and_chapter_numbering_with_lit_and_orphans():
    # §4.3 canonical sequences
    rp_keys = [k for k, _, _ in _section_sequence("research_paper", "qualitative", [])]
    assert rp_keys == ["abstract", "intro", "lit", "methods", "findings", "discussion", "conclusion"]

    ms_keys = [k for k, _, _ in _section_sequence("manuscript", "quantitative", [])]
    assert ms_keys == ["abstract", "intro", "methods", "findings", "discussion", "conclusion", "declarations", "cover_letter"]

    th_keys = [k for k, _, _ in _section_sequence("thesis", "qualitative", [])]
    assert th_keys == [
        "abstract",
        "acknowledgments",
        "intro",
        "lit",
        "framework",
        "methods",
        "findings",
        "discussion",
        "conclusion",
        "appendices",
    ]

    seq = _section_sequence("thesis", "qualitative", [])
    figs = [
        {"id": 1, "ref_key": "f1", "kind": "figure", "section_key": "lit.a", "order": 1},
        {"id": 2, "ref_key": "f2", "kind": "figure", "section_key": "lit.r", "order": 2},
        {"id": 3, "ref_key": "t1", "kind": "table", "section_key": "methods", "order": 3},
        {"id": 4, "ref_key": "f3", "kind": "figure", "section_key": "orphan_a", "order": 4},
        {"id": 5, "ref_key": "f4", "kind": "figure", "section_key": "orphan_b", "order": 5},
        {"id": 6, "ref_key": "t2", "kind": "table", "section_key": "orphan_b", "order": 6},
    ]

    chap_nums = _compute_figure_numbers(seq, figs, "chap")
    # lit is section #4 in thesis
    assert chap_nums["f1"] == "Figure 4.1"
    assert chap_nums["f2"] == "Figure 4.2"
    # methods is section #6 in thesis
    assert chap_nums["t1"] == "Table 6.1"
    # orphaned bucket is len(seq)+1 = 11, counting sequentially across all orphaned sections
    assert chap_nums["f3"] == "Figure 11.1"
    assert chap_nums["f4"] == "Figure 11.2"
    assert chap_nums["t2"] == "Table 11.1"

    doc_nums = _compute_figure_numbers(seq, figs, "doc")
    assert doc_nums == {
        "f1": "Figure 1",
        "f2": "Figure 2",
        "f3": "Figure 3",
        "f4": "Figure 4",
        "t1": "Table 1",
        "t2": "Table 2",
    }


def test_markdown_and_docx_export_tables_and_figures(tmp_path, monkeypatch):
    upload_root = tmp_path / "uploads"
    monkeypatch.setattr(settings, "upload_dir", str(upload_root))

    client = TestClient(app)
    headers = _auth_headers(client, "export_sync@paperwise.edu")
    pid = _create_project(client, headers, doc_type="research_paper")

    # Create figures and tables
    f_png = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Raster chart"},
    ).json()
    png_bytes = _make_png_bytes(4, 4)
    client.post(
        f"/api/projects/{pid}/figures/{f_png['id']}/image",
        headers=headers,
        files={"file": ("raster.png", png_bytes, "image/png")},
    )

    f_svg = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "Vector fallback"},
    ).json()
    client.post(
        f"/api/projects/{pid}/figures/{f_svg['id']}/image",
        headers=headers,
        files={"file": ("diagram.svg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", "image/svg+xml")},
    )

    f_empty = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "findings", "caption": "No image yet"},
    ).json()

    t_esc = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={
            "kind": "table",
            "section_key": "findings",
            "caption": "Escaping & padding",
            "data_json": {
                "cols": ["Col|A", "Col\nB", "Col C"],
                "rows": [["a|b", "line1\r\nline2"], ["x", "y", "z", "extra"]],
            },
        },
    ).json()

    t_no_rows = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={
            "kind": "table",
            "section_key": "methods",
            "caption": "Empty rows preserved",
            "data_json": {"cols": ["Header1", "Header2"], "rows": []},
        },
    ).json()

    t_blank_cell = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={
            "kind": "table",
            "section_key": "methods",
            "caption": "Blank cell preserved",
            "data_json": {"cols": ["H1", "H2"], "rows": [["", "OnlyRight"]]},
        },
    ).json()

    client.put(
        f"/api/projects/{pid}/sections/methods",
        headers=headers,
        json={
            "key": "methods",
            "title": "Methods",
            "text_plain": f"[[{t_no_rows['ref_key']}]]\n\n[[{t_blank_cell['ref_key']}]]",
            "word_count": 2,
        },
    )
    client.put(
        f"/api/projects/{pid}/sections/findings",
        headers=headers,
        json={
            "key": "findings",
            "title": "Findings",
            "text_plain": (
                f"See {{{{{f_png['ref_key']}}}}} and {{{{{t_esc['ref_key']}}}}}.\n\n"
                f"[[{f_png['ref_key']}]]\n\n"
                f"[[{f_svg['ref_key']}]]\n\n"
                f"[[{f_empty['ref_key']}]]\n\n"
                f"[[{t_esc['ref_key']}]]"
            ),
            "word_count": 10,
        },
    )

    # Markdown export checks
    md_res = client.get(f"/api/projects/{pid}/export/markdown", headers=headers)
    assert md_res.status_code == 200
    md = md_res.text
    assert "![Raster chart](raster.png)" in md
    assert "**Figure 1.** Raster chart" in md
    assert "**Figure 3.** No image yet" in md
    assert "_[Figure placeholder]_" in md
    assert "| Col\\|A | Col B | Col C |" in md
    assert "| --- | --- | --- |" in md
    assert "| a\\|b | line1 line2 |  |" in md
    assert "| x | y | z |" in md
    assert "extra" not in md

    # DOCX export checks
    docx_res = client.get(f"/api/projects/{pid}/export/docx", headers=headers)
    assert docx_res.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(docx_res.content))
    names = zf.namelist()
    assert any(n.startswith("word/media/") for n in names), f"Expected embedded image in {names}"

    parsed = Document(io.BytesIO(docx_res.content))
    para_texts = [p.text for p in parsed.paragraphs]
    assert "[Figure image: diagram.svg]" in para_texts
    assert "[Figure placeholder]" in para_texts
    assert "Figure 1. Raster chart" in para_texts

    # Verify explicit empty rows & blank cells preserved (no Sample A/B fallback)
    assert len(parsed.tables) == 3
    tbl_empty = parsed.tables[0]
    assert len(tbl_empty.rows) == 1
    assert [c.text for c in tbl_empty.rows[0].cells] == ["Header1", "Header2"]

    tbl_blank = parsed.tables[1]
    assert len(tbl_blank.rows) == 2
    assert [c.text for c in tbl_blank.rows[1].cells] == ["", "OnlyRight"]

    # Direct unit test on graceful Markdown table fallback when cols is missing
    md_graceful = export_markdown_doc(
        {"title": "Graceful", "doc_type": "research_paper", "method": "qualitative"},
        [{"key": "findings", "text_plain": "[[t1]]"}],
        [{"id": 1, "ref_key": "t1", "kind": "table", "section_key": "findings", "caption": "No cols", "data_json": {}}],
        [],
    )
    assert "**Table 1.** No cols" in md_graceful

    # Direct unit test on DOCX fallback when image_path is missing on disk
    docx_missing_img = export_docx_bytes(
        {"title": "Missing Img", "doc_type": "research_paper", "method": "qualitative"},
        [{"key": "findings", "text_plain": "[[f1]]"}],
        [
            {
                "id": 1,
                "ref_key": "f1",
                "kind": "figure",
                "section_key": "findings",
                "caption": "Gone",
                "data_json": {"image_path": str(Path(tmp_path) / "nonexistent.png"), "image_filename": "gone.png"},
            }
        ],
        [],
    )
    parsed_missing = Document(io.BytesIO(docx_missing_img))
    assert "[Figure image: gone.png]" in [p.text for p in parsed_missing.paragraphs]
