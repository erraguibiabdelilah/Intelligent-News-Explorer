"""INE-44 : monte le module Analytics de M3/M1 dans notre API FastAPI (sans le modifier).

Le service d'origine (erraguibi_repo/analytics_service) est monté sous /analytics :
POST /analytics/api/analytics/events, GET /analytics/api/analytics/overview, etc.
L'agent y écrit directement (même base SQLite), sans appel réseau.
"""
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# Dépôt du groupe : backend/ et analytics_service/ sont voisins ; ancienne copie locale : ../erraguibi_repo/.
_DEFAULT_ROOT = next((p for p in (HERE.parent / "analytics_service", HERE.parent / "erraguibi_repo" / "analytics_service") if p.is_dir()),
                     HERE.parent / "analytics_service")
ROOT = Path(os.getenv("ANALYTICS_ROOT", _DEFAULT_ROOT))
DB = Path(os.getenv("ANALYTICS_DB_PATH", HERE / "data" / "analytics.db"))

if str(ROOT) not in sys.path:
    sys.path.append(str(ROOT))  # en dernier : ne masque aucun de nos modules


def init() -> None:
    from app.database import initialize_database
    DB.parent.mkdir(parents=True, exist_ok=True)
    initialize_database(DB)


def create_mounted_app():
    from app.main import create_app
    return create_app(DB)


def insert_event(fields: dict) -> None:
    from app.models import AnalyticsEventCreate
    from app.repository import EventRepository
    EventRepository(DB).insert(AnalyticsEventCreate(**fields))
