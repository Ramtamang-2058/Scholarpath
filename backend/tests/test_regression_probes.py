import io
import struct
import zlib

from docx import Document
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.services.exporter import export_docx_bytes, export_markdown_doc


def _make_png(width: int = 2, height: int = 2) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x11\x22\x33\xff" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def _make_minimal_webp() -> bytes:
    return b"RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00\x00\x00"


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Probe User", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_probe_security_boundaries_and_cross_user_isolation(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    client = TestClient(app)
    owner_h = _auth_headers(client, "probe_owner@paperwise.edu")
    other_h = _auth_headers(client, "probe_other@paperwise.edu")

    pid_owner = client.post(
        "/api/projects",
        headers=owner_h,
        json={"title": "Owner Project", "doc_type": "research_paper", "method": "qualitative"},
    ).json()["id"]
    pid_other = client.post(
        "/api/projects",
        headers=other_h,
        json={"title": "Other Project", "doc_type": "research_paper", "method": "qualitative"},
    ).json()["id"]

    # image_path injection on POST /figures is stripped and GET .../image returns 404
    created = client.post(
        f"/api/projects/{pid_owner}/figures",
        headers=owner_h,
        json={
            "kind": "figure",
            "section_key": "findings",
            "caption": "Injected POST",
            "data_json": {"image_path": "/etc/passwd", "image_filename": "passwd"},
        },
    )
    assert created.status_code == 200
    fig = created.json()
    assert fig["has_image"] is False
    assert "image_path" not in fig["data_json"]
    assert client.get(f"/api/projects/{pid_owner}/figures/{fig['id']}/image", headers=owner_h).status_code == 404

    # image_path injection on PUT /figures/{id} is stripped and GET .../image returns 404
    updated = client.put(
        f"/api/projects/{pid_owner}/figures/{fig['id']}",
        headers=owner_h,
        json={
            "kind": "figure",
            "section_key": "findings",
            "caption": "Injected PUT",
            "data_json": {"image_path": "/etc/passwd"},
        },
    )
    assert updated.status_code == 200
    assert updated.json()["has_image"] is False
    assert client.get(f"/api/projects/{pid_owner}/figures/{fig['id']}/image", headers=owner_h).status_code == 404

    # Disallowed extensions, empty file, > 10MB rejected
    fid = fig["id"]
    for bad_name, content, mime, code in [
        ("page.html", b"<script>alert(1)</script>", "text/html", 400),
        ("bin.exe", b"MZ", "application/octet-stream", 400),
        (".png", _make_png(), "image/png", 400),
        ("empty.png", b"", "image/png", 400),
        ("too_big.png", b"x" * (10 * 1024 * 1024 + 1), "image/png", 413),
    ]:
        resp = client.post(
            f"/api/projects/{pid_owner}/figures/{fid}/image",
            headers=owner_h,
            files={"file": (bad_name, content, mime)},
        )
        assert resp.status_code == code, bad_name

    # SVG upload + hardened serving headers
    svg_resp = client.post(
        f"/api/projects/{pid_owner}/figures/{fid}/image",
        headers=owner_h,
        files={"file": ("diagram.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml")},
    )
    assert svg_resp.status_code == 200
    svg_get = client.get(f"/api/projects/{pid_owner}/figures/{fid}/image", headers=owner_h)
    assert svg_get.status_code == 200
    assert svg_get.headers["x-content-type-options"] == "nosniff"
    assert svg_get.headers["content-security-policy"] == "default-src 'none'; style-src 'unsafe-inline'"
    assert svg_get.headers["content-disposition"].startswith("attachment; filename=")

    # Cross-user isolation across image and reorder endpoints
    assert client.get(f"/api/projects/{pid_owner}/figures/{fid}/image", headers=other_h).status_code == 404
    assert (
        client.post(
            f"/api/projects/{pid_owner}/figures/{fid}/image",
            headers=other_h,
            files={"file": ("x.png", _make_png(), "image/png")},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/projects/{pid_owner}/figures/{fid}/image", headers=other_h).status_code == 404
    assert client.post(f"/api/projects/{pid_owner}/figures/reorder", headers=other_h, json={"ordered_ids": [fid]}).status_code == 404

    fig_other = client.post(
        f"/api/projects/{pid_other}/figures",
        headers=other_h,
        json={"kind": "figure", "section_key": "findings", "caption": "Other fig"},
    ).json()
    re_other = client.post(
        f"/api/projects/{pid_other}/figures/reorder",
        headers=other_h,
        json={"ordered_ids": [fid, fig_other["id"]]},
    )
    assert re_other.status_code == 200
    assert [x["id"] for x in re_other.json()] == [fig_other["id"]]


def test_probe_docx_and_markdown_webp_and_malformed_table_rows(tmp_path):
    webp_path = tmp_path / "sample.webp"
    webp_path.write_bytes(_make_minimal_webp())

    # WEBP image in DOCX falls back gracefully instead of 500
    docx_webp = export_docx_bytes(
        {"title": "WEBP Fallback", "doc_type": "research_paper", "method": "quantitative"},
        [{"key": "findings", "text_plain": "[[f1]]"}],
        [
            {
                "id": 1,
                "ref_key": "f1",
                "kind": "figure",
                "section_key": "findings",
                "caption": "WebP figure",
                "data_json": {"image_path": str(webp_path), "image_filename": "sample.webp"},
            }
        ],
        [],
    )
    parsed_webp = Document(io.BytesIO(docx_webp))
    assert "[Figure image: sample.webp]" in [p.text for p in parsed_webp.paragraphs]

    # Non-list row entries and None cells must not crash DOCX export or render literal "None"
    figures = [
        {
            "id": 2,
            "ref_key": "t1",
            "kind": "table",
            "section_key": "findings",
            "caption": "Malformed and None cells",
            "data_json": {"cols": ["A", "B"], "rows": [None, [None, 42]]},
        }
    ]
    md = export_markdown_doc(
        {"title": "Table Resilience", "doc_type": "research_paper", "method": "quantitative"},
        [{"key": "findings", "text_plain": "[[t1]]"}],
        figures,
        [],
    )
    assert "|  | 42 |" in md

    docx_bytes = export_docx_bytes(
        {"title": "Table Resilience", "doc_type": "research_paper", "method": "quantitative"},
        [{"key": "findings", "text_plain": "[[t1]]"}],
        figures,
        [],
    )
    parsed_tbl = Document(io.BytesIO(docx_bytes))
    assert len(parsed_tbl.tables) == 1
    assert [c.text for c in parsed_tbl.tables[0].rows[1].cells] == ["", ""]
    assert [c.text for c in parsed_tbl.tables[0].rows[2].cells] == ["", "42"]
