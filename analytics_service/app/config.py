import os
from pathlib import Path


SERVICE_ROOT = Path(__file__).resolve().parents[1]


def get_database_path() -> Path:
    configured_path = os.getenv("ANALYTICS_DB_PATH")
    if configured_path:
        return Path(configured_path).expanduser().resolve()
    return SERVICE_ROOT / "data" / "analytics.db"
