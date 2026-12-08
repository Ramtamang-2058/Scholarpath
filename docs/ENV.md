# Environment Guidelines

## Rules
- Never commit `.env` files or secrets. Only commit `.env.example`.
- Use `dev` defaults safe for local only; production must override secrets, admin credentials, and URLs.
- All config goes through `backend/app/core/config.py` (`pydantic-settings`).
- Frontend uses `VITE_*` vars only; never put secrets in frontend env.

## Backend (`backend/.env`)
Copy from `backend/.env.example`.

| Var | Required | Default | Purpose |
|---|---|---:|---|
| `APP_NAME` | no | Scholarpath API | Service name |
| `ENVIRONMENT` | no | dev | `dev` / `prod` |
| `SECRET_KEY` | prod yes | change-me-in-dev-only | JWT signing secret; use long random value |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | 10080 | JWT expiry |
| `DATABASE_URL` | no | sqlite:///./scholarpath.db | SQLAlchemy DB URL; use Postgres in prod |
| `CORS_ORIGINS` | no | `:5173` & `:5174` origins | JSON/list of allowed Researcher + Admin origins |
| `UPLOAD_DIR` | no | ./uploads | Local file & figure upload directory |
| `OPENAI_API_KEY` | no | empty | Enables OpenAI-compatible AI calls; empty uses deterministic grounded fallback |
| `OPENAI_BASE_URL` | no | https://api.openai.com/v1 | OpenAI-compatible endpoint |
| `AI_MODEL` | no | gpt-4o-mini | Default LLM tier |
| `ADMIN_EMAIL` | prod yes | admin@paperwise.dev | Bootstrapped Master Control administrator email |
| `ADMIN_PASSWORD` | prod yes | paperwise-admin-dev | Default local dev admin password (MUST override in prod) |
| `ADMIN_MASTER_KEY` | prod yes | pw-master-dev | Master Key for headless/quick admin auth (MUST override in prod) |
| `MAIN_PORT` | no | 8000 | Public Researcher API port |
| `ADMIN_PORT` | no | 8001 | Isolated Master Control API + UI port |
| `ADMIN_UI_PORT` | no | 5174 | Isolated Vite Admin dev server port |

## Frontend (`frontend/.env`)
Copy from `frontend/.env.example`.

| Var | Required | Default | Purpose |
|---|---|---:|---|
| `VITE_API_BASE` | no | /api | Researcher API base; Vite proxies `:5173/api` -> `:8000` |

## Production Checklist
- Set strong random `SECRET_KEY`, `ADMIN_PASSWORD`, and `ADMIN_MASTER_KEY` (and set `ENVIRONMENT=prod`).
- Use Postgres `DATABASE_URL`.
- Restrict `CORS_ORIGINS` to your production domains.
- Keep Master Control (`ADMIN_PORT` `8001` / `dist-admin`) behind private VPN, firewall ACL, or SSH tunnel.
- Move uploads to S3-compatible storage with regular backups.
