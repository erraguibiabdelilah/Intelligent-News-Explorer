import pytest

from app.database import initialize_database
from app.repository import EventRepository


@pytest.fixture
def database_path(tmp_path):
    path = tmp_path / "analytics-test.db"
    initialize_database(path)
    return path


@pytest.fixture
def event_repository(database_path):
    return EventRepository(database_path)
