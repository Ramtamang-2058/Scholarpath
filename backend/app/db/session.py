from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema():
    """Create tables and safely backfill new columns on existing SQLite databases."""
    Base.metadata.create_all(bind=engine)
    if not settings.database_url.startswith("sqlite"):
        return
    migrations = {
        "users": [
            ("is_active", "BOOLEAN DEFAULT 1"),
            ("is_admin", "BOOLEAN DEFAULT 0"),
        ],
        "projects": [
            ("topic", "TEXT DEFAULT ''"),
            ("stage", "VARCHAR(32) DEFAULT 'drafting'"),
            ("plan_json", "TEXT DEFAULT '[]'"),
            ("themes_json", "TEXT DEFAULT '[]'"),
            ("custom_sections_json", "TEXT DEFAULT '[]'"),
            ("concept_map_json", "TEXT DEFAULT '{\"nodes\":[],\"edges\":[]}'"),
            ("playground_text", "TEXT DEFAULT ''"),
        ],
        "source_files": [
            ("status", "VARCHAR(16) DEFAULT 'active'"),
            ("lines_json", "TEXT DEFAULT '[]'"),
            ("analysis_json", "TEXT DEFAULT '{}'"),
        ],
        "figures": [
            ("ref_key", "VARCHAR(32) DEFAULT ''"),
        ],
    }
    with engine.begin() as conn:
        for table, cols in migrations.items():
            existing = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))
