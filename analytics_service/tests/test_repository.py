from datetime import datetime, timezone

from app.models import AnalyticsEventCreate, EventType


def test_insert_read_and_list_events(event_repository):
    event = AnalyticsEventCreate(
        session_id="session-abc",
        event_type=EventType.ARTICLE_VIEW,
        timestamp=datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc),
        article_id="ag-demo-17",
        category_id="Sports",
        metadata={"source": "test"},
    )

    inserted = event_repository.insert(event)
    fetched = event_repository.get(inserted.event_id)
    listed = event_repository.list_for_session("session-abc")

    assert inserted.event_id
    assert fetched == inserted
    assert len(listed) == 1
    assert listed[0].article_id == "ag-demo-17"
    assert listed[0].metadata == {"source": "test"}
    assert listed[0].timestamp.tzinfo is not None


def test_list_events_validates_pagination(event_repository):
    try:
        event_repository.list_for_session("session-1", limit=0)
    except ValueError as error:
        assert "limit must be between" in str(error)
    else:
        raise AssertionError("invalid limit should be rejected")

    try:
        event_repository.list_for_session("session-1", offset=-1)
    except ValueError as error:
        assert "offset must be" in str(error)
    else:
        raise AssertionError("negative offset should be rejected")
