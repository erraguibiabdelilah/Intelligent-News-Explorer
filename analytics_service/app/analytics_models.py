from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict

from .models import CategoryId


class PeriodResponse(BaseModel):
    start_date: date | None
    end_date: date | None


class AnalyticsOverviewResponse(PeriodResponse):
    recorded_events: int
    visits: int
    article_views: int
    searches: int
    distinct_sessions: int


class PopularArticle(BaseModel):
    article_id: str
    views: int
    content_mode: Literal["demo", "real", "mixed", "unknown"]


class PopularArticlesResponse(PeriodResponse):
    items: list[PopularArticle]


class PopularCategory(BaseModel):
    category_id: CategoryId
    clicks: int


class PopularCategoriesResponse(PeriodResponse):
    items: list[PopularCategory]


class RecommendationArticleCTR(BaseModel):
    article_id: str
    impressions: int
    clicks: int
    ctr_percent: float
    content_mode: Literal["demo", "real", "mixed", "unknown"]


class RecommendationsResponse(PeriodResponse):
    impressions: int
    clicks: int
    ctr_percent: float
    by_article: list[RecommendationArticleCTR]


class AgentFeedbackResponse(PeriodResponse):
    useful: int
    not_useful: int
    total: int
    satisfaction_percent: float
