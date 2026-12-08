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

    # 4. 5-Agent Coordination Run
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
    assert ag["voice_summary"]["suggestion_count"] >= 1
