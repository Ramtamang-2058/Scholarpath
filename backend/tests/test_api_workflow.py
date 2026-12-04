import io
import zipfile

from fastapi.testclient import TestClient

from app.main import app


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Dr. Researcher", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_full_researcher_workflow():
    client = TestClient(app)
    headers = _auth_headers(client, "researcher.test@paperwise.edu")

    # 1. Seed sample thesis project
    seed = client.post("/api/projects/seed-demo", headers=headers)
    assert seed.status_code == 200, seed.text
    pid = seed.json()["id"]

    # 2. Fetch project detail
    detail = client.get(f"/api/projects/{pid}", headers=headers)
    assert detail.status_code == 200
    body = detail.json()
    assert len(body["files"]) == 3
    assert len(body["figures"]) == 4
    assert len(body["references"]) == 3
    assert len(body["project"]["plan_json"]) == 10

    # 3. Discuss -> Finalize brief -> Grounded AI points & draft
    d1 = client.post(
        f"/api/projects/{pid}/section-state/methods/discuss",
        headers=headers,
        json={"message": "We used phenomenology across three rural schools chosen purposively."},
    )
    assert d1.status_code == 200
    assert len(d1.json()["discuss_json"]) >= 3

    brief = client.put(
        f"/api/projects/{pid}/section-state/methods",
        headers=headers,
        json={"brief_text": "• Phenomenology across three purposively sampled schools", "brief_finalized": True},
    )
    assert brief.status_code == 200
    assert brief.json()["brief_finalized"] is True

    ai_pts = client.post(
        f"/api/projects/{pid}/ai/guidance",
        headers=headers,
        json={"section_key": "methods", "text": "", "mode": "points"},
    )
    assert ai_pts.status_code == 200
    pts_data = ai_pts.json()
    assert pts_data["grounded"] is True
    assert any(p["line"] is not None for p in pts_data["points"])

    # 4. Upload a text file, verify lines endpoint, Trash -> Restore
    up = client.post(
        f"/api/projects/{pid}/files",
        headers=headers,
        files={"file": ("field_notes.txt", b"Line one about ethics.\nLine two about student routine.", "text/plain")},
        data={"section_hint": "Methods"},
    )
    assert up.status_code == 200, up.text
    fid = up.json()["id"]
    assert up.json()["line_count"] == 2

    lines_res = client.get(f"/api/projects/{pid}/files/{fid}/lines", headers=headers)
    assert lines_res.status_code == 200
    assert lines_res.json()["lines"][1] == "Line two about student routine."

    assert client.post(f"/api/projects/{pid}/files/{fid}/trash", headers=headers).status_code == 200
    assert client.post(f"/api/projects/{pid}/files/{fid}/restore", headers=headers).status_code == 200

    # 5. Keywords & Title screening
    kw = client.get(f"/api/projects/{pid}/research/keywords", headers=headers)
    assert kw.status_code == 200
    assert len(kw.json()["sets"]) == 3

    scr = client.post(
        f"/api/projects/{pid}/research/screen",
        headers=headers,
        json={"titles": ["Student motivation and rural home learning in Nepal", "Quantum chromodynamics lattice calculations"]},
    )
    assert scr.status_code == 200
    items = scr.json()
    assert items[0]["verdict"] in {"yes", "maybe"}
    assert items[1]["verdict"] == "no"

    # 6. BibTeX import
    bib = client.post(
        f"/api/projects/{pid}/references/import-bibtex",
        headers=headers,
        json={"bibtex": "@article{adhikari2023,\nauthor={Adhikari, S.},\nyear={2023},\ntitle={Rural Connectivity},\njournal={Nepal Tech Journal}\n}"},
    )
    assert bib.status_code == 200
    assert bib.json()["imported"] == 1

    # 7. Safe version restore (snapshots current text first)
    client.put(
        f"/api/projects/{pid}/sections/conclusion",
        headers=headers,
        json={"key": "conclusion", "title": "Conclusion", "text_plain": "Temporary modified conclusion.", "word_count": 3},
    )
    first_ver_id = body["versions"][0]["id"]
    rest = client.post(f"/api/projects/{pid}/versions/{first_ver_id}/restore", headers=headers)
    assert rest.status_code == 200
    after_restore = client.get(f"/api/projects/{pid}", headers=headers).json()
    assert after_restore["versions"][0]["label"].startswith("Before restoring")

    # 8. Audit & Exports (Markdown + real DOCX zip)
    audit = client.get(f"/api/projects/{pid}/audit", headers=headers)
    assert audit.status_code == 200
    assert "plan_verdict" in audit.json()

    md_res = client.get(f"/api/projects/{pid}/export/markdown", headers=headers)
    assert md_res.status_code == 200
    assert "Bhattarai, 2021" in md_res.text

    docx_res = client.get(f"/api/projects/{pid}/export/docx", headers=headers)
    assert docx_res.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(docx_res.content))
    assert "word/document.xml" in zf.namelist()
