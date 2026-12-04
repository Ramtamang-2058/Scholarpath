# Environment Guidelines

## Rules
- Never commit `.env` files or secrets. Only commit `.env.example`.
- Use `dev` defaults safe for local only; production must override secrets/URLs.
- All config goes through `backend/app/core/config.py` (`pydantic-settings`).
- Frontend uses `VITE_*` vars only; never put secrets in frontend env.

## Backend (`backend/.env`)
Copy from `backend/.env.example`.

| Var | Required | Default | Purpose |
|---|---|---:|---|
| `APP_NAME` | no | Paperwise API | Service name |
| `ENVIRONMENT` | no | dev | `dev`/`prod` |
| `SECRET_KEY` | prod yes | dev-insecure | JWT signing secret; use long random value |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | 10080 | JWT expiry |
| `DATABASE_URL` | no | sqlite:///./paperwise.db | SQLAlchemy DB URL; use Postgres in prod |
| `CORS_ORIGINS` | no | localhost:5173 | JSON/list of allowed origins |
| `UPLOAD_DIR` | no | ./uploads | Local file storage path |
| `OPENAI_API_KEY` | no | empty | Enables real AI provider; empty uses fallback |
| `OPENAI_BASE_URL` | no | https://api.openai.com/v1 | OpenAI-compatible endpoint |
| `AI_MODEL` | no | gpt-4o-mini | Model name for provider |

## Frontend (`frontend/.env`)
Copy from `frontend/.env.example`.

| Var | Required | Default | Purpose |
|---|---|---:|---|
| `VITE_API_BASE` | no | /api | Backend API base; Vite proxies in dev |

## Production Checklist
- Set strong `SECRET_KEY`.
- Use Postgres `DATABASE_URL`.
- Set strict `CORS_ORIGINS`.
- Move uploads to S3-compatible storage.
- Put HTTPS reverse proxy in front.
- Add rate limiting, logging, backups, secret manager.
