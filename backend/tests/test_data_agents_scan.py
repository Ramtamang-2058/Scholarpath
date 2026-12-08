import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Data Researcher", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_data_analysis_image_scan_context_bus_and_multi_agent_pipeline():
    client = TestClient(app)
    headers = _auth_headers(client, "data.agents@paperwise.edu")

    proj = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "Survey motivation study",
            "topic": "Effects of study environment on student motivation scores.",
            "doc_type": "research_paper",
            "method": "quantitative",
        },
    ).json()
    pid = proj["id"]

    # 1. CSV Dataset local 0-token stats analysis
    csv_bytes = b"Group,Score,Hours\nSchoolA,82,4.5\nSchoolA,78,3.8\nSchoolB,65,2.0\nSchoolB,70,2.5\n"
    csv_res = client.post(
        f"/api/projects/{pid}/data/analyze",
        headers=headers,
        files={"file": ("survey.csv", csv_bytes, "text/csv")},
    )
    assert csv_res.status_code == 200, csv_res.text
    data_out = csv_res.json()["analysis"]
    assert data_out["kind"] == "tabular"
    assert data_out["row_count"] == 4
    assert "N=4" in data_out["compact_summary"]

    # 2. Image scan inspection via Pillow
    img = Image.new("RGB", (320, 180), color=(43, 58, 140))
    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")
    img_res = client.post(
        f"/api/projects/{pid}/data/analyze",
        headers=headers,
        files={"file": ("chart_scan.png", img_buf.getvalue(), "image/png")},
    )
    assert img_res.status_code == 200, img_res.text
    scan_out = img_res.json()["analysis"]
    assert scan_out["kind"] == "image_scan"
    assert scan_out["scan"]["width"] == 320
    assert scan_out["scan"]["height"] == 180

    # 3. Selective Context Bus & Token Savings
    bus_res = client.get(f"/api/projects/{pid}/context-bus", headers=headers)
    assert bus_res.status_code == 200, bus_res.text
    bus = bus_res.json()
    assert len(bus["packets"]) == 4
    assert bus["selective_tokens_estimate"] > 0

    # 4. Excel/SPSS Formula Evaluator & PNG Chart Generator
    csv_id = csv_res.json()["file"]["id"]
    f_res = client.post(
        f"/api/projects/{pid}/data/formula",
        headers=headers,
        json={"file_id": csv_id, "expression": "mean(Score) / mean(Hours)"},
    )
    assert f_res.status_code == 200, f_res.text
    assert f_res.json()["result"] > 10

    chart_res = client.post(
        f"/api/projects/{pid}/data/generate-chart",
        headers=headers,
        json={"title": "Mean Score by School", "labels": ["SchoolA", "SchoolB"], "values": [80.0, 67.5]},
    )
    assert chart_res.status_code == 200, chart_res.text
    fig_id = chart_res.json()["id"]
    img_get = client.get(f"/api/projects/{pid}/figures/{fig_id}/image", headers=headers)
    assert img_get.status_code == 200
    assert img_get.headers["content-type"] == "image/png"

    # 5. Custom section + Yes/No Mindmap
    patch_sec = client.patch(
        f"/api/projects/{pid}",
        headers=headers,
        json={"custom_sections_json": [{"key": "sec_ethics", "title": "Ethical Reflections"}]},
    )
    assert patch_sec.status_code == 200
    assert patch_sec.json()["custom_sections_json"][0]["title"] == "Ethical Reflections"

    cmap = client.post(f"/api/projects/{pid}/concept-map/generate", headers=headers).json()
    assert any(e.get("polarity") in {"yes", "no"} for e in cmap["edges"])

    # 6. 5-Agent Coordination Run
    client.put(
        f"/api/projects/{pid}/sections/intro",
        headers=headers,
        json={
            "key": "intro",
            "title": "Introduction",
            "text_plain": "It is worth noting that we delve into how study hours relate to student motivation.",
            "word_count": 15,
        },
    )
    ag_res = client.post(
        f"/api/projects/{pid}/agents/run",
        headers=headers,
        json={"target_section": "intro"},
    )
    assert ag_res.status_code == 200, ag_res.text
    ag = ag_res.json()
    assert len(ag["agent_trace"]) == 5
    assert ag["agent_trace"][0]["agent"] == "Athena Router"
    assert ag["voice_summary"]["suggestion_count"] >= 1

    hum_all = client.post(f"/api/projects/{pid}/agents/humanize-all", headers=headers)
    assert hum_all.status_code == 200, hum_all.text
    h_data = hum_all.json()
    assert h_data["agent"] == "Athena Voice"
    assert h_data["section_count"] >= 1
    assert h_data["sections"][0]["key"] == "intro"
