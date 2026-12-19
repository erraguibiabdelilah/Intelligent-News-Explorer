import sqlite3
from datetime import datetime

from fastapi.testclient import TestClient

from app.analytics_repository import AnalyticsRepository
from app.main import create_app
from app.models import AnalyticsEventCreate
from app.repository import EventRepository


def add_event(repository, event_type, timestamp, session_id="session-a", **details):
    if event_type == "page_view":
        details.setdefault("page_path", "/")
    return repository.insert(AnalyticsEventCreate(
        session_id=session_id,
        event_type=event_type,
        timestamp=datetime.fromisoformat(timestamp.replace("Z", "+00:00")),
        **details,
    ))


def test_overview_and_rankings_count_only_non_demo_interactions(database_path):
    events = EventRepository(database_path)
    add_event(events, "page_view", "2026-12-01T10:00:00Z")
    add_event(events, "page_view", "2026-12-01T10:01:00Z", session_id="session-b")
    add_event(events, "article_view", "2026-12-01T10:02:00Z", article_id="article-a", metadata={"content_mode": "demo"})
    add_event(events, "article_view", "2026-12-01T10:03:00Z", article_id="article-a", metadata={"content_mode": "demo"})
    add_event(events, "article_view", "2026-12-01T10:04:00Z", article_id="article-b", metadata={"content_mode": "real"})
    add_event(events, "article_view", "2026-12-01T10:05:00Z", article_id="demo-article", metadata={"data_mode": "demo"})
    add_event(events, "search", "2026-12-01T10:06:00Z", metadata={"query": "climate"})
    add_event(events, "search", "2026-12-01T10:07:00Z", metadata={"data_mode": "demo"})
    add_event(events, "category_click", "2026-12-01T10:08:00Z", category_id="World")
    add_event(events, "category_click", "2026-12-01T10:09:00Z", category_id="World")
    add_event(events, "category_click", "2026-12-01T10:10:00Z", category_id="Sports")
    add_event(events, "category_click", "2026-12-01T10:11:00Z", category_id="Business", metadata={"data_mode": "demo"})

    analytics = AnalyticsRepository(database_path)
    assert analytics.overview() == {
        "start_date": None, "end_date": None, "visits": 2,
        "article_views": 3, "searches": 1, "distinct_sessions": 2, "recorded_events": 9,
    }
    assert analytics.popular_articles()["items"] == [
        {"article_id": "article-a", "views": 2, "content_mode": "demo"},
        {"article_id": "article-b", "views": 1, "content_mode": "real"},
    ]
    assert analytics.popular_categories()["items"] == [
        {"category_id": "World", "clicks": 2},
        {"category_id": "Sports", "clicks": 1},
    ]


def test_recommendation_ctr_uses_matching_impressions_only(database_path):
    events = EventRepository(database_path)
    add_event(events, "recommendation_impression", "2026-12-01T10:00:00Z", article_id="article-a", recommendation_id="rec-a", metadata={"content_mode": "demo"})
    add_event(events, "recommendation_click", "2026-12-01T10:01:00Z", article_id="article-a", recommendation_id="rec-a", metadata={"content_mode": "demo"})
    add_event(events, "recommendation_impression", "2026-12-01T10:02:00Z", article_id="article-b", recommendation_id="rec-b", metadata={"content_mode": "real"})
    add_event(events, "recommendation_impression", "2026-12-01T10:03:00Z", article_id="demo-article", recommendation_id="rec-demo", metadata={"data_mode": "demo"})
    add_event(events, "recommendation_click", "2026-12-01T10:04:00Z", article_id="demo-article", recommendation_id="rec-demo", metadata={"data_mode": "demo"})
    # Simulate a legacy/imported orphan row: the aggregation must still pair click to impression.
    with sqlite3.connect(database_path) as connection:
        connection.execute("DROP TRIGGER trg_recommendation_click_requires_impression")
        connection.execute(
            """INSERT INTO analytics_events
               (event_id, session_id, event_type, timestamp, article_id, recommendation_id)
               VALUES ('orphan-click', 'session-a', 'recommendation_click',
                       '2026-12-01T10:05:00Z', 'article-c', 'rec-orphan')"""
        )

    result = AnalyticsRepository(database_path).recommendations()
    assert result["impressions"] == 2
    assert result["clicks"] == 1
    assert result["ctr_percent"] == 50.0
    assert result["by_article"] == [
        {"article_id": "article-a", "impressions": 1, "clicks": 1, "ctr_percent": 100.0, "content_mode": "demo"},
        {"article_id": "article-b", "impressions": 1, "clicks": 0, "ctr_percent": 0.0, "content_mode": "real"},
    ]


def test_ctr_is_zero_without_impressions_and_empty_db_returns_no_fabricated_rows(database_path):
    result = AnalyticsRepository(database_path).recommendations()
    assert result["impressions"] == 0
    assert result["clicks"] == 0
    assert result["ctr_percent"] == 0.0
    assert result["by_article"] == []

    overview = AnalyticsRepository(database_path).overview()
    assert overview == {
        "start_date": None, "end_date": None, "visits": 0,
        "article_views": 0, "searches": 0, "distinct_sessions": 0, "recorded_events": 0,
    }
    assert AnalyticsRepository(database_path).popular_articles()["items"] == []
    assert AnalyticsRepository(database_path).popular_categories()["items"] == []


def test_date_range_is_start_and_end_inclusive(database_path):
    events = EventRepository(database_path)
    add_event(events, "page_view", "2026-12-01T23:59:59Z")
    add_event(events, "page_view", "2026-12-02T00:00:00Z")
    add_event(events, "page_view", "2026-12-02T23:59:59Z", session_id="session-b")
    add_event(events, "page_view", "2026-12-03T00:00:00Z", session_id="session-c")

    result = AnalyticsRepository(database_path).overview(
        datetime.fromisoformat("2026-12-02").date(), datetime.fromisoformat("2026-12-02").date(),
    )
    assert result["visits"] == 2
    assert result["distinct_sessions"] == 2
    assert result["start_date"] == result["end_date"] == "2026-12-02"


def test_analytics_endpoints_and_invalid_period(tmp_path):
    app = create_app(tmp_path / "api-analytics.db")
    with TestClient(app) as client:
        overview = client.get("/api/analytics/overview")
        articles = client.get("/api/analytics/popular-articles?limit=3&start_date=2026-12-01&end_date=2026-12-02")
        categories = client.get("/api/analytics/popular-categories")
        recommendations = client.get("/api/analytics/recommendations")
        invalid_period = client.get("/api/analytics/overview?start_date=2026-12-03&end_date=2026-12-01")

    assert overview.status_code == articles.status_code == categories.status_code == recommendations.status_code == 200
    assert overview.json()["distinct_sessions"] == 0
    assert articles.json()["items"] == []
    assert categories.json()["items"] == []
    assert recommendations.json()["ctr_percent"] == 0
    assert invalid_period.status_code == 422
