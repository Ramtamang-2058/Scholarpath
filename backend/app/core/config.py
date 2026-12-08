from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Scholarpath API"
    environment: str = "dev"
    secret_key: str = "change-me-in-dev-only"
    access_token_expire_minutes: int = 60 * 24 * 7
    database_url: str = "sqlite:///./scholarpath.db"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ]
    upload_dir: str = "./uploads"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    ai_model: str = "gpt-4o-mini"
    admin_email: str = "admin@paperwise.dev"
    admin_password: str = "paperwise-admin-dev"
    admin_master_key: str = "pw-master-dev"
    main_port: int = 8000
    admin_port: int = 8001
    admin_ui_port: int = 5174

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
