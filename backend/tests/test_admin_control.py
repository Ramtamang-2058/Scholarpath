from fastapi.testclient import TestClient

from app.admin_main import app as admin_app
from app.core.config import settings
from app.main import app as main_app


def _admin_headers(admin_client: TestClient) -> dict[str, str]:
    r = admin_client.post(
        "/admin-api/auth/login",
        json={"email": settings.admin_email, "password": settings.admin_password},
    )
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_port_isolation_and_auth_boundaries():
    main_client = TestClient(main_app)
    admin_client = TestClient(admin_app)

    # Admin API routes must NOT exist on the public Researcher app (:8000)
    assert main_client.get("/admin-api/health").status_code == 404
    assert main_client.get("/admin-api/overview").status_code == 404

    # Admin health & UI entry exist on isolated admin app (:8001)
    h = admin_client.get("/admin-api/health")
    assert h.status_code == 200
    assert h.json()["port"] == settings.admin_port

    ui_root = admin_client.get("/", follow_redirects=False)
    ui_admin = admin_client.get("/admin", follow_redirects=False)
    assert ui_root.status_code in (200, 307)
    assert ui_admin.status_code in (200, 307)

    # Regular researcher user cannot log in or use admin endpoints
    reg = main_client.post(
        "/api/auth/register",
        json={"email": "regular.user@paperwise.edu", "name": "Normal User", "password": "securepassword123"},
    )
    if reg.status_code == 400:
        reg = main_client.post(
            "/api/auth/login",
            json={"email": "regular.user@paperwise.edu", "password": "securepassword123"},
        )
    assert reg.status_code == 200
    user_tok = reg.json()["access_token"]

    denied_login = admin_client.post(
        "/admin-api/auth/login",
        json={"email": "regular.user@paperwise.edu", "password": "securepassword123"},
    )
    assert denied_login.status_code == 403

    denied_ov = admin_client.get("/admin-api/overview", headers={"Authorization": f"Bearer {user_tok}"})
    assert denied_ov.status_code == 403

    # Master key login works with or without an email supplied
    mk = admin_client.post("/admin-api/auth/login", json={"master_key": settings.admin_master_key})
    assert mk.status_code == 200
    assert mk.json()["access_token"]

    mk_with_other_email = admin_client.post(
        "/admin-api/auth/login",
        json={"email": "regular.user@paperwise.edu", "master_key": settings.admin_master_key},
    )
    assert mk_with_other_email.status_code == 200
    assert mk_with_other_email.json()["access_token"]


def test_admin_controls_users_projects_action_items_and_logs():
    main_client = TestClient(main_app)
    admin_client = TestClient(admin_app)
    adm_headers = _admin_headers(admin_client)

    try:
        # 1. Create a researcher + project on main port
        reg = main_client.post(
            "/api/auth/register",
            json={"email": "managed.author@paperwise.edu", "name": "Managed Author", "password": "securepassword123"},
        )
        if reg.status_code == 400:
            reg = main_client.post(
                "/api/auth/login",
                json={"email": "managed.author@paperwise.edu", "password": "securepassword123"},
            )
        assert reg.status_code == 200
        user_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        proj = main_client.post("/api/projects/seed-demo", headers=user_headers)
        assert proj.status_code == 200
        pid = proj.json()["id"]

        # 2. Overview & cross-port project visibility
        ov = admin_client.get("/admin-api/overview", headers=adm_headers)
        assert ov.status_code == 200
        assert ov.json()["counts"]["projects"] >= 1

        projs = admin_client.get("/admin-api/projects?q=Rural", headers=adm_headers).json()
        assert any(p["id"] == pid for p in projs)

        # Admin stage update & Athena multi-agent audit
        up_p = admin_client.patch(f"/admin-api/projects/{pid}", headers=adm_headers, json={"stage": "review"})
        assert up_p.status_code == 200
        assert up_p.json()["stage"] == "review"

        agent_res = admin_client.post(f"/admin-api/projects/{pid}/agents/run", headers=adm_headers)
        assert agent_res.status_code == 200
        assert agent_res.json()["context_bus"]["token_savings_pct"] > 0

        # 3. User plan upgrade & suspension enforcement on main port
        users = admin_client.get("/admin-api/users?q=managed.author@paperwise.edu", headers=adm_headers).json()
        assert len(users) == 1
        uid = users[0]["id"]

        susp = admin_client.patch(
            f"/admin-api/users/{uid}",
            headers=adm_headers,
            json={"plan": "pro", "is_active": False},
        )
        assert susp.status_code == 200
        assert susp.json()["plan"] == "pro"
        assert susp.json()["is_active"] is False

        # Suspended user blocked on main Researcher API
        assert main_client.get("/api/projects", headers=user_headers).status_code == 403

        # Restore active user
        admin_client.patch(f"/admin-api/users/{uid}", headers=adm_headers, json={"is_active": True})
        assert main_client.get("/api/projects", headers=user_headers).status_code == 200

        # 4. Global platform switches (allow_registration + maintenance_mode) affect main port
        ctrl_off = admin_client.patch(
            "/admin-api/controls",
            headers=adm_headers,
            json={"allow_registration": False, "maintenance_mode": True, "maintenance_message": "Upgrading DB"},
        )
        assert ctrl_off.status_code == 200

        blocked_reg = main_client.post(
            "/api/auth/register",
            json={"email": "blocked.new@paperwise.edu", "name": "Blocked", "password": "securepassword123"},
        )
        assert blocked_reg.status_code == 403
        assert main_client.get("/api/projects", headers=user_headers).status_code == 503

        # Restore defaults before cleanup
        admin_client.patch(
            "/admin-api/controls",
            headers=adm_headers,
            json={"allow_registration": True, "maintenance_mode": False, "maintenance_message": ""},
        )

        # 5. Action Items full CRUD + status filtering
        created = admin_client.post(
            "/admin-api/action-items",
            headers=adm_headers,
            json={
                "title": "Audit thesis references for Nepal study",
                "category": "quality",
                "priority": "critical",
                "project_id": pid,
                "due_note": "Before export",
            },
        )
        assert created.status_code == 200
        aid = created.json()["id"]
        assert created.json()["status"] == "todo"

        moved = admin_client.patch(
            f"/admin-api/action-items/{aid}",
            headers=adm_headers,
            json={"status": "done", "assignee": "Athena Lead"},
        )
        assert moved.status_code == 200
        assert moved.json()["status"] == "done"

        done_items = admin_client.get("/admin-api/action-items?status=done&priority=critical", headers=adm_headers).json()
        assert any(i["id"] == aid for i in done_items)

        assert admin_client.delete(f"/admin-api/action-items/{aid}", headers=adm_headers).status_code == 200

        # 6. Activity logs track both Researcher (:8000) and Admin (:8001) actions
        logs = admin_client.get("/admin-api/logs?limit=50", headers=adm_headers).json()
        ports_seen = {row["port"] for row in logs}
        actions_seen = {row["action"] for row in logs}
        assert settings.admin_port in ports_seen
        assert "action_item.created" in actions_seen
        assert "admin.athena_pipeline_run" in actions_seen
    finally:
        # Guarantee controls return to clean defaults even if an assertion fails
        admin_client.patch(
            "/admin-api/controls",
            headers=adm_headers,
            json={"allow_registration": True, "maintenance_mode": False, "maintenance_message": ""},
        )
