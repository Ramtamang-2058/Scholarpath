# Paperwise Master Control Admin Guide

Paperwise isolates platform administration, global feature switches, user/project governance, operational action items, and cross-port audit logging on a dedicated control plane so **no admin routes are ever exposed on the public Researcher port (`8000`)**.

---

## 1. Port Topology & Isolation

| Plane | FastAPI App | Port | Frontend Entry | Exposed Routes |
| :--- | :--- | :--- | :--- | :--- |
| **Researcher Studio** | `app.main:app` | `8000` (API) / `5173` (UI) | `index.html` | `/api/auth/*`, `/api/projects/*`, `/api/system/status` (`/admin-api/*` returns `404`) |
| **Master Control Admin** | `app.admin_main:app` | `8001` (API + built UI) / `5174` (Vite HMR) | `admin.html` (`dist-admin/`) | `/admin-api/*`, `/admin`, `/` |

---

## 2. How to Start & Sign In (Local Development)

### Start Admin Server
```bash
# Option A: Backend + pre-built UI together on port 8001
cd backend && .venv/bin/uvicorn app.admin_main:app --host 127.0.0.1 --port 8001

# Option B (optional HMR UI dev on port 5174 proxying /admin-api -> :8001)
cd frontend && npm run dev:admin
```

### Access URLs
- Direct backend-served Admin UI: **`http://127.0.0.1:8001/admin`** (or `http://127.0.0.1:8001/`)
- Vite Dev Admin UI: **`http://127.0.0.1:5174/admin`** (or `http://127.0.0.1:5174/`)

### Default Local Dev Credentials
Configured in `backend/app/core/config.py` (override via `.env` before deploying live):
- **Email**: `admin@paperwise.dev`
- **Password**: `paperwise-admin-dev`
- **Master Key**: `pw-master-dev` (use the **Master Key** tab on sign-in, or click **Fill dev login**)

---

## 3. Control Capabilities

1. **Command & Global Switches (`/admin-api/overview`, `/admin-api/controls`)**
   - Live counters for users (active/suspended), proposals vs. full studies, drafted words, sources/figures, disk KB, and open/blocked action items.
   - Global toggles enforced immediately on port `8000`:
     - `allow_registration` — closes or opens `/api/auth/register` (`403` when disabled)
     - `maintenance_mode` + `maintenance_message` — pauses non-admin Researcher endpoints with `503`
     - `default_plan` (`free` | `pro` | `institutional`), `ai_mode_override`, and `announcement_banner`

2. **Action Items Tracker (`/admin-api/action-items`)**
   - Create, search, prioritize (`low` | `medium` | `high` | `critical`), assign owners, set due notes, link optionally to a user or project, and transition status (`todo` -> `in_progress` -> `blocked` -> `done`).

3. **Users & Plans (`/admin-api/users`)**
   - Search users, change plan tier, suspend/activate accounts (blocks Researcher API login/access with `403`), grant/revoke admin role, reset temporary passwords, or delete accounts.

4. **Studies & Athena Audits (`/admin-api/projects`)**
   - Inspect any researcher study, change `stage` / `doc_type` / `method`, run **Athena 5-Agent** selective-context audits, queue linked Action Items in one click, or delete test projects.

5. **Cross-Port Live Activity Trail (`/admin-api/logs`)**
   - Unified audit feed recording events from both `:8000` (`auth`, `project`, `agent`) and `:8001` (`admin`, `action_item`) with actor email, port badge, action name, and structured metadata.
