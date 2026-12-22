from datetime import datetime, timezone
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class EventType(str, Enum):
    PAGE_VIEW = "page_view"
    ARTICLE_VIEW = "article_view"
    CATEGORY_CLICK = "category_click"
    CATEGORY_VIEW = "category_view"
    RECOMMENDATION_IMPRESSION = "recommendation_impression"
    RECOMMENDATION_CLICK = "recommendation_click"
    SEARCH = "search"
    PROFILE_UPDATE = "profile_update"
    DIGEST_GENERATED = "digest_generated"
    AGENT_FEEDBACK = "agent_feedback"


AGENT_FEEDBACK_RATINGS = ("useful", "not_useful")


class CategoryId(str, Enum):
    WORLD = "World"
    SPORTS = "Sports"
    BUSINESS = "Business"
    SCI_TECH = "Sci/Tech"


class AnalyticsEventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    session_id: str = Field(min_length=1, max_length=128)
    event_type: EventType
    timestamp: datetime
    article_id: str | None = Field(default=None, min_length=1, max_length=128)
    category_id: CategoryId | None = None
    recommendation_id: str | None = Field(default=None, min_length=1, max_length=128)
    page_path: str | None = Field(default=None, min_length=1, max_length=2048)
    metadata: dict[str, Any] | None = None

    @field_validator("timestamp")
    @classmethod
    def timestamp_must_include_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("timestamp must include a timezone")
        return value.astimezone(timezone.utc)

    @model_validator(mode="after")
    def validate_event_fields(self):
        if self.event_type == EventType.PAGE_VIEW and not self.page_path:
            raise ValueError("page_view requires page_path")
        if self.event_type == EventType.ARTICLE_VIEW and not self.article_id:
            raise ValueError("article_view requires article_id")
        if self.event_type in (EventType.CATEGORY_CLICK, EventType.CATEGORY_VIEW) and not self.category_id:
            raise ValueError("category events require category_id")
        if self.event_type in (EventType.RECOMMENDATION_IMPRESSION, EventType.RECOMMENDATION_CLICK):
            if not self.article_id or not self.recommendation_id:
                raise ValueError("recommendation events require article_id and recommendation_id")
        if self.event_type == EventType.AGENT_FEEDBACK:
            rating = (self.metadata or {}).get("rating")
            if rating not in AGENT_FEEDBACK_RATINGS:
                raise ValueError("agent_feedback requires metadata.rating in " + ", ".join(AGENT_FEEDBACK_RATINGS))
        return self


class AnalyticsEventRecord(AnalyticsEventCreate):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, from_attributes=True)

    event_id: str
