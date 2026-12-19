import json
import uuid
from datetime import timezone
from pathlib import Path

from .database import database_connection
from .models import AnalyticsEventCreate, AnalyticsEventRecord


class EventRepository:
    def __init__(self, database_path: str | Path):
        self.database_path = Path(database_path)

    def insert(self, event: AnalyticsEventCreate) -> AnalyticsEventRecord:
        event_id = str(uuid.uuid4())
        values = event.model_dump(mode="python")
        timestamp = values["timestamp"].astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        metadata_json = json.dumps(values["metadata"], ensure_ascii=False) if values["metadata"] is not None else None

        with database_connection(self.database_path) as connection:
            connection.execute(
                """INSERT INTO analytics_events (
                    event_id, session_id, event_type, timestamp, article_id,
                    category_id, recommendation_id, page_path, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    event_id,
                    values["session_id"],
                    values["event_type"].value,
                    timestamp,
                    values["article_id"],
                    values["category_id"].value if values["category_id"] else None,
                    values["recommendation_id"],
                    values["page_path"],
                    metadata_json,
                ),
            )

        record = self.get(event_id)
        if record is None:
            raise RuntimeError("Inserted event could not be read back from SQLite.")
        return record

    def get(self, event_id: str) -> AnalyticsEventRecord | None:
        with database_connection(self.database_path) as connection:
            row = connection.execute(
                "SELECT * FROM analytics_events WHERE event_id = ?", (event_id,)
            ).fetchone()
        return _record_from_row(row) if row else None

    def list_for_session(self, session_id: str, limit: int = 100, offset: int = 0) -> list[AnalyticsEventRecord]:
        if not 1 <= limit <= 500:
            raise ValueError("limit must be between 1 and 500")
        if offset < 0:
            raise ValueError("offset must be zero or greater")

        with database_connection(self.database_path) as connection:
            rows = connection.execute(
                """SELECT * FROM analytics_events
                   WHERE session_id = ?
                   ORDER BY timestamp ASC, event_id ASC
                   LIMIT ? OFFSET ?""",
                (session_id, limit, offset),
            ).fetchall()
        return [_record_from_row(row) for row in rows]


def _record_from_row(row) -> AnalyticsEventRecord:
    values = dict(row)
    metadata_json = values.pop("metadata_json")
    values["metadata"] = json.loads(metadata_json) if metadata_json else None
    return AnalyticsEventRecord.model_validate(values)
