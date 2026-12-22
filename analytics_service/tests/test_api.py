import sqlite3

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_endpoint_initializes_and_checks_database(tmp_path):
    database_path = tmp_path / "nested" / "analytics.db"
    app = create_app(database_path)

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "analytics", "database": "ok"}
    assert database_path.exists()


def test_ingestion_endpoint_accepts_every_supported_event_type(tmp_path):
    database_path = tmp_path / "events.db"
    app = create_app(database_path)
    events = [
        {"event_type": "page_view", "page_path": "/", "session_id": "session-api"},
        {"event_type": "article_view", "article_id": "demo-1", "session_id": "session-api"},
        {"event_type": "category_click", "category_id": "Sports", "session_id": "session-api"},
        {"event_type": "category_view", "category_id": "World", "session_id": "session-api"},
        {
            "event_type": "recommendation_impression",
            "article_id": "demo-2",
            "recommendation_id": "recommendation-1",
            "session_id": "session-api",
        },
        {
            "event_type": "recommendation_click",
            "article_id": "demo-2",
            "recommendation_id": "recommendation-1",
            "session_id": "session-api",
        },
        {"event_type": "search", "session_id": "session-api", "metadata": {"query": "sports"}},
        {"event_type": "profile_update", "session_id": "session-api", "metadata": {"interests": ["World"]}},
        {"event_type": "digest_generated", "session_id": "session-api", "metadata": {"data_mode": "demo"}},
    ]

    with TestClient(app) as client:
        responses = [
            client.post(
                "/api/analytics/events",
                json={"timestamp": "2026-12-15T12:00:00Z", **event},
            )
            for event in events
        ]

    assert all(response.status_code == 201 for response in responses)
    assert all(response.json()["event_id"] for response in responses)
    assert [response.json()["event_type"] for response in responses] == [event["event_type"] for event in events]
    with sqlite3.connect(database_path) as connection:
        persisted_count = connection.execute("SELECT COUNT(*) FROM analytics_events").fetchone()[0]
    assert persisted_count == len(events)


def test_ingestion_endpoint_returns_validation_and_constraint_errors(tmp_path):
    app = create_app(tmp_path / "events.db")

    with TestClient(app) as client:
        invalid_model = client.post(
            "/api/analytics/events",
            json={"session_id": "s1", "event_type": "article_view", "timestamp": "2026-12-15T12:00:00Z"},
        )
        click_without_impression = client.post(
            "/api/analytics/events",
            json={
                "session_id": "s1",
                "event_type": "recommendation_click",
                "timestamp": "2026-12-15T12:00:00Z",
                "article_id": "demo-3",
                "recommendation_id": "recommendation-no-impression",
            },
        )

    assert invalid_model.status_code == 422
    assert click_without_impression.status_code == 409
    assert "matching impression" in click_without_impression.json()["detail"]


def test_ingestion_endpoint_allows_local_vite_origin(tmp_path):
    app = create_app(tmp_path / "events.db")
    with TestClient(app) as client:
        response = client.options(
            "/api/analytics/events",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_complete_interaction_journey_is_stored_in_order(tmp_path):
    database_path = tmp_path / "journey.db"
    app = create_app(database_path)
    journey = [
        {"event_type": "page_view", "page_path": "/"},
        {"event_type": "category_view", "category_id": "World"},
        {"event_type": "category_click", "category_id": "World"},
        {"event_type": "search", "metadata": {"query": "climat", "data_mode": "demo"}},
        {"event_type": "page_view", "page_path": "/recommendations"},
        {
            "event_type": "recommendation_impression",
            "article_id": "demo-4",
            "recommendation_id": "journey-rec-1",
            "metadata": {"data_mode": "demo"},
        },
        {
            "event_type": "recommendation_click",
            "article_id": "demo-4",
            "recommendation_id": "journey-rec-1",
            "metadata": {"data_mode": "demo"},
        },
        {"event_type": "article_view", "article_id": "demo-4", "category_id": "World", "metadata": {"data_mode": "demo"}},
        {"event_type": "profile_update", "metadata": {"category_ids": ["World"], "data_mode": "demo"}},
        {"event_type": "digest_generated", "metadata": {"article_count": 1, "data_mode": "demo"}},
    ]
    with TestClient(app) as client:
        responses = [
            client.post(
                "/api/analytics/events",
                json={"session_id": "journey-session", "timestamp": f"2026-12-15T12:00:{index:02d}Z", **event},
            )
            for index, event in enumerate(journey)
        ]

    assert all(response.status_code == 201 for response in responses)
    with sqlite3.connect(database_path) as connection:
        stored_types = [row[0] for row in connection.execute(
            "SELECT event_type FROM analytics_events WHERE session_id = ? ORDER BY timestamp, rowid",
            ("journey-session",),
        )]
    assert stored_types == [event["event_type"] for event in journey]


def test_agent_feedback_is_stored_and_summarised(tmp_path):
    app = create_app(tmp_path / "feedback.db")
    base = {"timestamp": "2026-12-15T12:00:00Z", "event_type": "agent_feedback"}

    with TestClient(app) as client:
        empty = client.get("/api/analytics/agent-feedback").json()
        for number, rating in enumerate(["useful", "useful", "useful", "not_useful"]):
            response = client.post(
                "/api/analytics/events",
                json={**base, "session_id": f"s{number}", "metadata": {"rating": rating, "request_id": f"r{number}"}},
            )
            assert response.status_code == 201
        refused = client.post(
            "/api/analytics/events", json={**base, "session_id": "s9", "metadata": {"rating": "meh"}}
        )
        summary = client.get("/api/analytics/agent-feedback").json()

    assert empty["total"] == 0 and empty["satisfaction_percent"] == 0.0
    assert refused.status_code == 422
    assert (summary["useful"], summary["not_useful"], summary["total"]) == (3, 1, 4)
    assert summary["satisfaction_percent"] == 75.0
