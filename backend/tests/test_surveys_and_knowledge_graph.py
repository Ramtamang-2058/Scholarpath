from fastapi.testclient import TestClient

from app.main import app


def _auth_headers(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/auth/register",
        json={"email": email, "name": "Dr. Survey Lead", "password": "securepassword123"},
    )
    if r.status_code == 400:
        r = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_survey_public_collection_apps_script_sync_and_graph_analysis():
    client = TestClient(app)
    headers = _auth_headers(client, "survey.lead@paperwise.edu")

    proj = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "Hybrid Seminar Motivation Study",
            "topic": "How structured peer feedback affects student engagement in hybrid seminars.",
            "doc_type": "thesis",
            "method": "mixed",
        },
    ).json()
    pid = proj["id"]

    # 1. Create Athena-generated survey
    created = client.post(
        f"/api/projects/{pid}/surveys",
        headers=headers,
        json={
            "title": "Student Motivation Survey",
            "description": "Anonymous 2-minute questionnaire for seminar participants.",
            "generate_with_athena": True,
        },
    )
    assert created.status_code == 200, created.text
    survey = created.json()
    sid = survey["id"]
    token = survey["share_token"]
    assert len(survey["questions"]) >= 4

    # 2. Generate Google Apps Script (.gs)
    gs = client.get(f"/api/projects/{pid}/surveys/{sid}/apps-script", headers=headers)
    assert gs.status_code == 200, gs.text
    script = gs.json()["script"]
    assert "FormApp.create" in script
    assert "addScaleItem" in script
    assert "addMultipleChoiceItem" in script
    assert "setDestination" in script

    # 3. Public shareable survey view & submission WITHOUT auth headers
    pub_get = client.get(f"/api/public/surveys/{token}")
    assert pub_get.status_code == 200, pub_get.text
    assert pub_get.json()["title"] == "Student Motivation Survey"

    pub_post = client.post(
        f"/api/public/surveys/{token}/responses",
        json={
            "respondent_label": "Participant 01",
            "answers": {
                "q_role": "Student / Participant",
                "q_clarity": 4,
                "q_motivation": 5,
                "q_barriers": ["Time management & daily schedule"],
                "q_reflection": "Weekly peer check-ins kept me accountable.",
            },
        },
    )
    assert pub_post.status_code == 200, pub_post.text
    assert pub_post.json()["ok"] is True

    # 4. Sync collected responses straight into Data Lab (read-only live snapshot)
    synced = client.post(f"/api/projects/{pid}/surveys/{sid}/sync-to-data-lab", headers=headers)
    assert synced.status_code == 200, synced.text
    sdata = synced.json()
    assert sdata["analysis"]["kind"] == "tabular"
    assert sdata["analysis"]["row_count"] == 1
    assert sdata["refreshed"] is False
    snap_id = sdata["file"]["id"]
    assert sdata["file"]["analysis"]["readonly"] is True

    # 4b. Submit 2nd response -> refreshing updates the same snapshot in place
    pub_post2 = client.post(
        f"/api/public/surveys/{token}/responses",
        json={
            "respondent_label": "Participant 02",
            "answers": {"q_role": "Educator / Practitioner", "q_clarity": 5, "q_motivation": 4},
        },
    )
    assert pub_post2.status_code == 200
    synced2 = client.post(f"/api/projects/{pid}/surveys/{sid}/sync-to-data-lab", headers=headers)
    assert synced2.status_code == 200
    assert synced2.json()["refreshed"] is True
    assert synced2.json()["file"]["id"] == snap_id
    s2_analysis = synced2.json()["analysis"]
    assert s2_analysis["row_count"] == 2
    # Metadata columns like ResponseID must never pollute correlations or variable summary rows
    assert "ResponseID" in (s2_analysis.get("meta_columns_skipped") or [])
    var_names = [r[0] for r in s2_analysis["summary_table"]["rows"]]
    assert "ResponseID" not in var_names
    assert not any(c["x"] == "ResponseID" or c["y"] == "ResponseID" for c in s2_analysis["correlations"])
    assert len(s2_analysis.get("group_comparisons") or []) >= 1
    assert len(s2_analysis.get("preview", {}).get("rows") or []) == 2

    # 4c. Duplicate working copy without modifying read-only original & clean columns safely
    dup = client.post(f"/api/projects/{pid}/data/files/{snap_id}/duplicate", headers=headers)
    assert dup.status_code == 200, dup.text
    copy_id = dup.json()["file"]["id"]
    assert copy_id != snap_id
    assert dup.json()["file"]["analysis"]["readonly"] is False
    assert dup.json()["file"]["analysis"]["origin"] == "working_copy"

    # Read-only original must reject direct mutation
    blocked_clean = client.post(
        f"/api/projects/{pid}/data/files/{snap_id}/clean",
        headers=headers,
        json={"drop_columns": ["ResponseID"]},
    )
    assert blocked_clean.status_code == 400

    # Working copy allows dropping columns cleanly
    cleaned = client.post(
        f"/api/projects/{pid}/data/files/{copy_id}/clean",
        headers=headers,
        json={"drop_columns": ["ResponseID", "SubmittedAt"]},
    )
    assert cleaned.status_code == 200, cleaned.text
    assert "ResponseID" not in cleaned.json()["analysis"]["preview"]["cols"]

    # 4d. Keyword sets must never leak unrelated education words on non-education domains
    from app.services.ai import build_keyword_sets

    med_kw = build_keyword_sets("Cardiac MRI Study", "Cardiac MRI", "quantitative")
    assert "student" not in med_kw["sets"][0]["query"].lower()

    # 5. Generate concept map & run Athena Knowledge Graph analysis
    cmap = client.post(f"/api/projects/{pid}/concept-map/generate", headers=headers)
    assert cmap.status_code == 200, cmap.text
    analysis = client.post(f"/api/projects/{pid}/concept-map/analyze", headers=headers)
    assert analysis.status_code == 200, analysis.text
    adata = analysis.json()
    assert adata["node_count"] >= 5
    assert adata["edge_count"] >= 4
    assert "Central Hub Concepts" in adata["discussion_brief"]
