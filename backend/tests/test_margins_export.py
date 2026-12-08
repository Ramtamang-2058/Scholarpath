import io
import json
import math
import struct
import zlib

from docx import Document
from fastapi.testclient import TestClient

from app.api.projects import _format_margin, _parse_margin, normalize_template_json
from app.core.config import settings
from app.db.session import SessionLocal
from app.main import app
from app.models.entities import Project
from app.services.exporter import export_docx_bytes, export_markdown_doc


def _make_png_bytes(width: int = 200, height: int = 100) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x11\x22\x33\xff" * width for _ in range(height))
    idat = zlib.compress(raw)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Margin Tester", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_parse_and_format_margin_edge_cases():
    # Reject bool, None, empty/non-numeric, NaN, +/-inf -> default
    for invalid in (True, False, None, "", "   ", "abc", "1.2.3", float("nan"), "NaN", float("inf"), float("-inf"), "inf", "-Infinity"):
        assert _parse_margin(invalid, 1.25) == 1.25
        assert _parse_margin(invalid, 0.8) == 0.8

    # Clamp finite numbers to [0.25, 3.0]
    assert _parse_margin(0, 1.25) == 0.25
    assert _parse_margin("0", 1.25) == 0.25
    assert _parse_margin(-1, 1.25) == 0.25
    assert _parse_margin("-2.5", 1.25) == 0.25
    assert _parse_margin(0.1, 1.25) == 0.25
    assert _parse_margin(5.0, 1.25) == 3.0
    assert _parse_margin("99", 1.25) == 3.0
    assert _parse_margin(" 0.75 ", 1.25) == 0.75

    # Clean formatting without trailing zeros
    assert _format_margin(1.0) == "1"
    assert _format_margin(1.25) == "1.25"
    assert _format_margin(0.5) == "0.5"
    assert _format_margin(0.75) == "0.75"
    assert _format_margin(2.0) == "2"
    assert _format_margin(1.2) == "1.2"


def test_default_and_legacy_single_margin_normalization():
    client = TestClient(app)
    headers = _auth_headers(client, "margins_default_legacy@paperwise.edu")

    # 1. Default project template margins
    created = client.post(
        "/api/projects",
        headers=headers,
        json={"title": "Default Margins Thesis", "topic": "Testing", "doc_type": "thesis", "method": "qualitative"},
    )
    assert created.status_code == 200, created.text
    tpl = created.json()["template_json"]
    assert tpl["margin"] == "1.25"
    assert tpl["margin_top"] == "1.25"
    assert tpl["margin_bottom"] == "1.25"
    assert tpl["margin_left"] == "1.25"
    assert tpl["margin_right"] == "1.25"

    # 2. Seed-demo also has default per-side margins
    demo = client.post("/api/projects/seed-demo", headers=headers)
    assert demo.status_code == 200, demo.text
    demo_tpl = demo.json()["template_json"]
    assert demo_tpl["margin_top"] == "1.25"
    assert demo_tpl["margin_bottom"] == "1.25"
    assert demo_tpl["margin_left"] == "1.25"
    assert demo_tpl["margin_right"] == "1.25"

    # 3. Legacy single-margin create (e.g. {"margin": "1.50"}) populates all 4 sides
    legacy_create = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "Legacy Single Margin",
            "topic": "Testing",
            "template_json": {"margin": "1.50"},
        },
    )
    assert legacy_create.status_code == 200, legacy_create.text
    ltpl = legacy_create.json()["template_json"]
    assert ltpl["margin"] == "1.5"
    assert ltpl["margin_top"] == "1.5"
    assert ltpl["margin_bottom"] == "1.5"
    assert ltpl["margin_left"] == "1.5"
    assert ltpl["margin_right"] == "1.5"

    # 4. Legacy DB row without per-side keys normalizes on read
    pid = legacy_create.json()["id"]
    with SessionLocal() as db:
        proj = db.get(Project, pid)
        assert proj is not None
        proj.template_json = json.dumps({"margin": "1.0", "font": "Times New Roman"})
        db.commit()

    reloaded = client.get(f"/api/projects/{pid}", headers=headers)
    assert reloaded.status_code == 200
    rtpl = reloaded.json()["project"]["template_json"]
    assert rtpl["margin"] == "1"
    assert rtpl["margin_top"] == "1"
    assert rtpl["margin_bottom"] == "1"
    assert rtpl["margin_left"] == "1"
    assert rtpl["margin_right"] == "1"

    # 5. Legacy single-margin PATCH updates all 4 sides
    patched = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={"template_json": {"margin": "2.0"}},
    )
    assert patched.status_code == 200
    ptpl = patched.json()["template_json"]
    assert ptpl["margin"] == "2"
    assert ptpl["margin_top"] == "2"
    assert ptpl["margin_bottom"] == "2"
    assert ptpl["margin_left"] == "2"
    assert ptpl["margin_right"] == "2"


def test_per_side_patch_persistence_reload_and_invalid_inputs():
    client = TestClient(app)
    headers = _auth_headers(client, "margins_perside@paperwise.edu")

    created = client.post(
        "/api/projects",
        headers=headers,
        json={"title": "Asymmetric Margins Study", "topic": "Testing"},
    )
    assert created.status_code == 200
    pid = created.json()["id"]

    # Patch asymmetric per-side margins
    p1 = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={
            "template_json": {
                "margin_top": 0.75,
                "margin_bottom": "1.50",
                "margin_left": "2.0",
                "margin_right": 1,
            }
        },
    )
    assert p1.status_code == 200, p1.text
    t1 = p1.json()["template_json"]
    assert t1["margin_top"] == "0.75"
    assert t1["margin_bottom"] == "1.5"
    assert t1["margin_left"] == "2"
    assert t1["margin_right"] == "1"
    assert t1["margin"] == "0.75"

    # Reload via GET /api/projects/{id}
    detail = client.get(f"/api/projects/{pid}", headers=headers)
    assert detail.status_code == 200
    dtpl = detail.json()["project"]["template_json"]
    assert dtpl["margin_top"] == "0.75"
    assert dtpl["margin_bottom"] == "1.5"
    assert dtpl["margin_left"] == "2"
    assert dtpl["margin_right"] == "1"
    assert dtpl["margin"] == "0.75"

    # Invalid / null per-side values in PATCH preserve existing values
    p_invalid = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={
            "template_json": {
                "margin": None,
                "margin_top": None,
                "margin_bottom": "abc",
                "margin_left": True,
                "margin_right": "",
            }
        },
    )
    assert p_invalid.status_code == 200, p_invalid.text
    ti = p_invalid.json()["template_json"]
    assert ti["margin_top"] == "0.75"
    assert ti["margin_bottom"] == "1.5"
    assert ti["margin_left"] == "2"
    assert ti["margin_right"] == "1"
    assert ti["margin"] == "0.75"

    # Out-of-bounds clamping on PATCH (0 -> 0.25, -1 -> 0.25, 5.0 -> 3)
    p_clamp = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={
            "template_json": {
                "margin_top": 0,
                "margin_bottom": -1,
                "margin_left": 5.0,
                "margin_right": "1.25",
            }
        },
    )
    assert p_clamp.status_code == 200
    tc = p_clamp.json()["template_json"]
    assert tc["margin_top"] == "0.25"
    assert tc["margin_bottom"] == "0.25"
    assert tc["margin_left"] == "3"
    assert tc["margin_right"] == "1.25"

    # Non-margin PATCH (e.g. ReferencesView updating cite) preserves per-side margins
    p_cite = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={"template_json": {**tc, "cite": "num"}},
    )
    assert p_cite.status_code == 200
    t_cite = p_cite.json()["template_json"]
    assert t_cite["cite"] == "num"
    assert t_cite["margin_top"] == "0.25"
    assert t_cite["margin_bottom"] == "0.25"
    assert t_cite["margin_left"] == "3"
    assert t_cite["margin_right"] == "1.25"

    # Direct unit test for NaN/inf and margin+side override in normalize_template_json
    nan_norm = normalize_template_json(
        {"margin": float("nan"), "margin_top": float("inf"), "margin_bottom": "-Infinity"},
        prev_tpl=t_cite,
    )
    assert nan_norm["margin_top"] == "0.25"
    assert nan_norm["margin_bottom"] == "0.25"
    assert math.isfinite(float(nan_norm["margin"]))

    combo = normalize_template_json({"margin": "1.5", "margin_top": "0.75"}, prev_tpl=t_cite)
    assert combo["margin_top"] == "0.75"
    assert combo["margin_bottom"] == "1.5"
    assert combo["margin_left"] == "1.5"
    assert combo["margin_right"] == "1.5"
    assert combo["margin"] == "0.75"


def test_docx_export_asymmetric_margins_and_figure_sizing(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    client = TestClient(app)
    headers = _auth_headers(client, "margins_docx@paperwise.edu")

    created = client.post(
        "/api/projects",
        headers=headers,
        json={"title": "DOCX Margin Test", "topic": "Testing", "doc_type": "thesis", "method": "qualitative"},
    )
    assert created.status_code == 200
    pid = created.json()["id"]

    # Set asymmetric margins: Top 0.75, Bottom 1.5, Left 2, Right 1
    patch = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={
            "template_json": {
                "margin_top": "0.75",
                "margin_bottom": "1.5",
                "margin_left": "2",
                "margin_right": "1",
            }
        },
    )
    assert patch.status_code == 200

    # Add a figure with an uploaded PNG and embed it in intro
    fig = client.post(
        f"/api/projects/{pid}/figures",
        headers=headers,
        json={"kind": "figure", "section_key": "intro", "caption": "Margin width check"},
    )
    assert fig.status_code == 200
    fid = fig.json()["id"]
    up = client.post(
        f"/api/projects/{pid}/figures/{fid}/image",
        headers=headers,
        files={"file": ("width_check.png", _make_png_bytes(400, 200), "image/png")},
    )
    assert up.status_code == 200

    sec = client.put(
        f"/api/projects/{pid}/sections/intro",
        headers=headers,
        json={
            "key": "intro",
            "title": "Introduction",
            "text_plain": "See figure below.\n\n[[f1]]",
            "word_count": 4,
        },
    )
    assert sec.status_code == 200

    # Export DOCX via API and inspect with python-docx
    docx_res = client.get(f"/api/projects/{pid}/export/docx", headers=headers)
    assert docx_res.status_code == 200
    doc = Document(io.BytesIO(docx_res.content))
    section = doc.sections[0]
    assert abs(section.top_margin.inches - 0.75) < 0.01
    assert abs(section.bottom_margin.inches - 1.5) < 0.01
    assert abs(section.left_margin.inches - 2.0) < 0.01
    assert abs(section.right_margin.inches - 1.0) < 0.01

    # Printable width = 8.5 - 2.0 - 1.0 = 5.5 -> capped at 5.2 in
    assert len(doc.inline_shapes) == 1
    assert abs(doc.inline_shapes[0].width.inches - 5.2) < 0.02

    # Narrower printable width: Left 2.5, Right 2.5 -> 8.5 - 5.0 = 3.5 in
    img_file = tmp_path / "chart.png"
    img_file.write_bytes(_make_png_bytes(400, 200))
    narrow_bytes = export_docx_bytes(
        project={
            "title": "Narrow Body",
            "doc_type": "thesis",
            "method": "qualitative",
            "template_json": {
                "margin": "1.25",
                "margin_top": "0.5",
                "margin_bottom": "0.75",
                "margin_left": "2.5",
                "margin_right": "2.5",
            },
        },
        sections=[{"key": "intro", "title": "Introduction", "text_plain": "[[f1]]"}],
        figures=[
            {
                "id": 1,
                "ref_key": "f1",
                "kind": "figure",
                "section_key": "intro",
                "caption": "Narrow figure",
                "data_json": {"image_path": str(img_file), "image_filename": "chart.png"},
                "order": 1,
            }
        ],
        references=[],
    )
    narrow_doc = Document(io.BytesIO(narrow_bytes))
    nsec = narrow_doc.sections[0]
    assert abs(nsec.top_margin.inches - 0.5) < 0.01
    assert abs(nsec.bottom_margin.inches - 0.75) < 0.01
    assert abs(nsec.left_margin.inches - 2.5) < 0.01
    assert abs(nsec.right_margin.inches - 2.5) < 0.01
    assert len(narrow_doc.inline_shapes) == 1
    assert abs(narrow_doc.inline_shapes[0].width.inches - 3.5) < 0.02

    # export_docx_bytes safely handles invalid/bool/NaN/inf/out-of-range margins
    safe_bytes = export_docx_bytes(
        project={
            "title": "Safe Fallback",
            "doc_type": "thesis",
            "method": "qualitative",
            "template_json": {
                "margin": True,
                "margin_top": float("nan"),
                "margin_bottom": float("inf"),
                "margin_left": 0,
                "margin_right": 9,
            },
        },
        sections=[],
        figures=[],
        references=[],
    )
    safe_doc = Document(io.BytesIO(safe_bytes))
    ssec = safe_doc.sections[0]
    assert abs(ssec.top_margin.inches - 1.25) < 0.01
    assert abs(ssec.bottom_margin.inches - 1.25) < 0.01
    assert abs(ssec.left_margin.inches - 0.25) < 0.01
    assert abs(ssec.right_margin.inches - 3.0) < 0.01

    # Markdown export remains clean and backward compatible
    md = export_markdown_doc(
        project={
            "title": "MD Compatibility",
            "doc_type": "thesis",
            "method": "qualitative",
            "template_json": {
                "margin": "0.75",
                "margin_top": "0.75",
                "margin_bottom": "1.5",
                "margin_left": "2",
                "margin_right": "1",
            },
        },
        sections=[{"key": "intro", "title": "Introduction", "text_plain": "Hello world."}],
        figures=[],
        references=[],
    )
    assert "# MD Compatibility" in md
    assert "Hello world." in md
