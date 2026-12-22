import sqlite3
from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from app.database import initialize_database
from app.models import AnalyticsEventCreate, EventType


def event(**overrides):
    data = {
        "session_id": "session-test-1",
        "event_type": EventType.ARTICLE_VIEW,
        "timestamp": datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc),
        "article_id": "article-123",
    }
    data.update(overrides)
    return AnalyticsEventCreate(**data)


def test_initialize_database_creates_table_indexes_and_schema_version(database_path):
    initialize_database(database_path)

    with sqlite3.connect(database_path) as connection:
        tables = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        indexes = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        version = connection.execute("PRAGMA user_version").fetchone()[0]

    assert "analytics_events" in tables
    assert "idx_analytics_session_timestamp" in indexes
    assert "idx_analytics_type_timestamp" in indexes
    assert "idx_analytics_article_timestamp" in indexes
    assert "idx_analytics_category_timestamp" in indexes
    assert "uq_recommendation_event_once" in indexes
    assert version == 2


def test_database_rejects_invalid_event_type_and_missing_article_id(database_path):
    with sqlite3.connect(database_path) as connection:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                """INSERT INTO analytics_events (event_id, session_id, event_type, timestamp)
                   VALUES ('bad-1', 'session-1', 'unknown_event', '2026-12-15T12:00:00Z')"""
            )
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                """INSERT INTO analytics_events (event_id, session_id, event_type, timestamp)
                   VALUES ('bad-2', 'session-1', 'article_view', '2026-12-15T12:00:00Z')"""
            )


def test_recommendation_click_must_follow_matching_impression(event_repository):
    impression = event(
        event_type=EventType.RECOMMENDATION_IMPRESSION,
        recommendation_id="recommendation-1",
    )
    click = event(
        event_type=EventType.RECOMMENDATION_CLICK,
        recommendation_id="recommendation-1",
    )

    with pytest.raises(sqlite3.IntegrityError, match="requires a matching impression"):
        event_repository.insert(click)

    event_repository.insert(impression)
    click_record = event_repository.insert(click)
    assert click_record.event_type == EventType.RECOMMENDATION_CLICK


def test_duplicate_recommendation_impression_is_rejected(event_repository):
    impression = event(
        event_type=EventType.RECOMMENDATION_IMPRESSION,
        recommendation_id="recommendation-2",
    )
    event_repository.insert(impression)

    with pytest.raises(sqlite3.IntegrityError):
        event_repository.insert(impression)


def test_pydantic_requires_event_specific_fields_and_timezone():
    with pytest.raises(ValidationError, match="article_view requires article_id"):
        event(article_id=None)
    with pytest.raises(ValidationError, match="page_view requires page_path"):
        event(event_type=EventType.PAGE_VIEW)
    with pytest.raises(ValidationError, match="category events require category_id"):
        event(event_type=EventType.CATEGORY_CLICK, article_id=None)
    with pytest.raises(ValidationError, match="timestamp must include a timezone"):
        event(timestamp=datetime(2026, 12, 15, 12, 0))


def test_event_category_is_constrained(database_path):
    with sqlite3.connect(database_path) as connection:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                """INSERT INTO analytics_events (event_id, session_id, event_type, timestamp, category_id)
                   VALUES ('bad-category', 'session-1', 'category_click', '2026-12-15T12:00:00Z', 'Politics')"""
            )


OLD_V1_SCHEMA = """
CREATE TABLE analytics_events (
    event_id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('page_view', 'article_view', 'category_click',
        'category_view', 'recommendation_impression', 'recommendation_click', 'search',
        'profile_update', 'digest_generated')),
    timestamp TEXT NOT NULL,
    article_id TEXT, category_id TEXT, recommendation_id TEXT, page_path TEXT, metadata_json TEXT
);
PRAGMA user_version = 1;
"""


def test_v1_database_is_migrated_and_keeps_its_events(tmp_path):
    path = tmp_path / "old.db"
    with sqlite3.connect(path) as connection:
        connection.executescript(OLD_V1_SCHEMA)
        connection.execute(
            "INSERT INTO analytics_events (event_id, session_id, event_type, timestamp, page_path) "
            "VALUES ('old-1', 's1', 'page_view', '2026-12-15T12:00:00Z', '/')"
        )
    connection.close()

    initialize_database(path)

    with sqlite3.connect(path) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 2
        assert connection.execute("SELECT COUNT(*) FROM analytics_events").fetchone()[0] == 1
        connection.execute(
            "INSERT INTO analytics_events (event_id, session_id, event_type, timestamp, metadata_json) "
            "VALUES ('new-1', 's1', 'agent_feedback', '2026-12-15T12:01:00Z', '{\"rating\": \"useful\"}')"
        )
        tables = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    connection.close()
    assert "analytics_events_v1" not in tables


def test_agent_feedback_requires_a_valid_rating():
    with pytest.raises(ValidationError):
        event(event_type=EventType.AGENT_FEEDBACK, article_id=None)
    with pytest.raises(ValidationError):
        event(event_type=EventType.AGENT_FEEDBACK, article_id=None, metadata={"rating": "great"})
    ok = event(event_type=EventType.AGENT_FEEDBACK, article_id=None, metadata={"rating": "not_useful"})
    assert ok.metadata["rating"] == "not_useful"
