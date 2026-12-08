import io
import zipfile

from docx import Document
from docx.shared import Inches, Pt
from fastapi.testclient import TestClient

from app.main import app


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Prof. Author", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_proposal_promote_concept_map_humanizer_and_university_template():
    client = TestClient(app)
    headers = _auth_headers(client, "proposal.author@paperwise.edu")

    # 1. Create a research proposal project
    create = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "Climate resilience in Himalayan agriculture",
            "topic": "How smallholder farmers adapt irrigation practices under shifting monsoon patterns.",
            "doc_type": "proposal",
            "method": "mixed",
        },
    )
    assert create.status_code == 200, create.text
    proj = create.json()
    pid = proj["id"]
    assert proj["stage"] == "proposal"
    assert len(proj["plan_json"]) == 10

    # 2. Save proposal sections & playground scratchpad
    assert client.put(
        f"/api/projects/{pid}/sections/title_rationale",
        headers=headers,
        json={"key": "title_rationale", "title": "Title & background", "text_plain": "Monsoon variability threatens mountain harvests.", "word_count": 5},
    ).status_code == 200
    assert client.put(
        f"/api/projects/{pid}/sections/problem_statement",
        headers=headers,
        json={"key": "problem_statement", "title": "Problem statement & gap", "text_plain": "Few studies link indigenous canals with sensor data.", "word_count": 8},
    ).status_code == 200

    patch_pg = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={"playground_text": "Rough brainstorming note on irrigation governance."},
    )
    assert patch_pg.status_code == 200
    assert "irrigation governance" in patch_pg.json()["playground_text"]

    # 3. Upload a source file and generate a grounded Concept Map
    up = client.post(
        f"/api/projects/{pid}/files",
        headers=headers,
        files={"file": ("irrigation_study.txt", b"Smallholder farmers rely on shared stone canals.\nMonsoon delays cut yields by 18 percent.", "text/plain")},
        data={"section_hint": "Literature review"},
    )
    assert up.status_code == 200

    cmap_res = client.post(f"/api/projects/{pid}/concept-map/generate", headers=headers)
    assert cmap_res.status_code == 200, cmap_res.text
    cmap = cmap_res.json()
    assert len(cmap["nodes"]) >= 5
    assert len(cmap["edges"]) >= 4
    assert any(n.get("role") == "evidence" and n.get("line") is not None for n in cmap["nodes"])

    # 4. Run Author Voice & Humanizer Coach
    hum = client.post(
        f"/api/projects/{pid}/ai/humanize",
        headers=headers,
        json={
            "text": "In today's rapidly evolving world, it is worth noting that we delve into how farmers utilize water in order to survive.",
            "section_key": "title_rationale",
        },
    )
    assert hum.status_code == 200, hum.text
    hdata = hum.json()
    assert hdata["word_count"] > 10
    assert len(hdata["suggestions"]) >= 3
    assert "use" in hdata["polished_preview"].lower()

    # 5. Upload a real university .docx template and verify rule extraction + export
    tpl_doc = Document()
    sec = tpl_doc.sections[0]
    sec.top_margin = Inches(1.0)
    sec.bottom_margin = Inches(1.0)
    sec.left_margin = Inches(1.5)
    sec.right_margin = Inches(1.0)
    normal = tpl_doc.styles["Normal"]
    normal.font.name = "Georgia"
    normal.font.size = Pt(11)
    tpl_doc.add_paragraph("Tribhuvan University Thesis Format")
    buf = io.BytesIO()
    tpl_doc.save(buf)

    up_tpl = client.post(
        f"/api/projects/{pid}/template/upload",
        headers=headers,
        files={"file": ("tu_thesis_template.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert up_tpl.status_code == 200, up_tpl.text
    tpl_out = up_tpl.json()["project"]["template_json"]
    assert tpl_out["font"] == "Georgia"
    assert tpl_out["size"] == 11
    assert tpl_out["margin_left"] == "1.5"
    assert tpl_out["custom_template_name"] == "tu_thesis_template.docx"

    # 6. Promote proposal -> thesis and verify text & safety snapshot preserved
    prom = client.post(
        f"/api/projects/{pid}/promote",
        headers=headers,
        json={"target_doc_type": "thesis"},
    )
    assert prom.status_code == 200, prom.text
    assert prom.json()["doc_type"] == "thesis"
    assert prom.json()["stage"] == "drafting"

    detail = client.get(f"/api/projects/{pid}", headers=headers).json()
    intro = [s for s in detail["sections"] if s["key"] == "intro"][0]
    assert "Monsoon variability threatens mountain harvests." in intro["text_plain"]
    assert "Few studies link indigenous canals with sensor data." in intro["text_plain"]
    assert any(v["label"] == "Before promoting proposal" for v in detail["versions"])

    # 7. Export DOCX using the uploaded university template
    docx_res = client.get(f"/api/projects/{pid}/export/docx", headers=headers)
    assert docx_res.status_code == 200
    zf = zipfile.ZipFile(io.BytesIO(docx_res.content))
    assert "word/document.xml" in zf.namelist()
    doc_xml = zf.read("word/document.xml").decode("utf-8", errors="ignore")
    assert "Tribhuvan University Thesis Format" in doc_xml
