import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


SCHEMA_VERSION = 2
SCHEMA_PATH = Path(__file__).with_name("schema.sql")

_V1_OBJECTS = (
    "DROP TRIGGER IF EXISTS trg_recommendation_click_requires_impression;"
    "DROP INDEX IF EXISTS idx_analytics_session_timestamp;"
    "DROP INDEX IF EXISTS idx_analytics_type_timestamp;"
    "DROP INDEX IF EXISTS idx_analytics_article_timestamp;"
    "DROP INDEX IF EXISTS idx_analytics_category_timestamp;"
    "DROP INDEX IF EXISTS idx_analytics_recommendation_id;"
    "DROP INDEX IF EXISTS uq_recommendation_event_once;"
    "ALTER TABLE analytics_events RENAME TO analytics_events_v1;"
)
_COPY_V1_EVENTS = (
    "INSERT INTO analytics_events (event_id, session_id, event_type, timestamp, article_id, "
    "category_id, recommendation_id, page_path, metadata_json) "
    "SELECT event_id, session_id, event_type, timestamp, article_id, "
    "category_id, recommendation_id, page_path, metadata_json "
    "FROM analytics_events_v1 ORDER BY rowid"
)


# Version 2 adds the 'agent_feedback' event type to the CHECK constraint.
# SQLite cannot alter a CHECK constraint, so the v1 table is set aside, the
# schema creates the new table, and the existing events are copied unchanged.
def _set_aside_v1_table(connection: sqlite3.Connection) -> bool:
    has_table = connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'analytics_events'"
    ).fetchone()
    if not has_table:
        return False
    connection.executescript(_V1_OBJECTS)
    return True


def _copy_v1_events(connection: sqlite3.Connection) -> None:
    connection.execute(_COPY_V1_EVENTS)
    connection.execute("DROP TABLE analytics_events_v1")


def connect(database_path: str | Path) -> sqlite3.Connection:
    connection = sqlite3.connect(str(database_path), timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 5000")
    return connection


@contextmanager
def database_connection(database_path: str | Path) -> Iterator[sqlite3.Connection]:
    connection = connect(database_path)
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database(database_path: str | Path) -> None:
    path = Path(database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    schema = SCHEMA_PATH.read_text(encoding="utf-8")

    with database_connection(path) as connection:
        current_version = connection.execute("PRAGMA user_version").fetchone()[0]
        if current_version > SCHEMA_VERSION:
            raise RuntimeError(
                f"Database schema version {current_version} is newer than supported version {SCHEMA_VERSION}."
            )
        migrating = current_version == 1 and _set_aside_v1_table(connection)
        connection.executescript(schema)
        if migrating:
            _copy_v1_events(connection)
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")


def check_database(database_path: str | Path) -> bool:
    with database_connection(database_path) as connection:
        return connection.execute("SELECT 1").fetchone()[0] == 1
