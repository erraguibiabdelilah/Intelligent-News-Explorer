import sqlite3
import os
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import get_database_path
from .analytics_models import (
    AgentFeedbackResponse,
    AnalyticsOverviewResponse,
    PopularArticlesResponse,
    PopularCategoriesResponse,
    RecommendationsResponse,
)
from .analytics_repository import AnalyticsRepository
from .database import check_database, initialize_database
from .models import AnalyticsEventCreate, AnalyticsEventRecord
from .repository import EventRepository


class HealthResponse(BaseModel):
    status: str
    service: str
    database: str


def create_app(database_path: str | Path | None = None) -> FastAPI:
    db_path = Path(database_path) if database_path is not None else get_database_path()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        initialize_database(db_path)
        yield

    app = FastAPI(
        title="Intelligent News Explorer Analytics",
        description="Standalone SQLite event storage service for portal interactions.",
        version="0.1.0",
        lifespan=lifespan,
    )
    configured_origins = os.environ.get("ANALYTICS_CORS_ORIGINS", "")
    allowed_origins = [origin.strip() for origin in configured_origins.split(",") if origin.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins or [
            "http://localhost:5173", "http://127.0.0.1:5173",
            "http://localhost:4173", "http://127.0.0.1:4173",
        ],
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )
    app.state.database_path = db_path

    @app.get("/health", response_model=HealthResponse, tags=["health"])
    def health(request: Request) -> HealthResponse:
        try:
            check_database(request.app.state.database_path)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error
        return HealthResponse(status="ok", service="analytics", database="ok")

    @app.post(
        "/api/analytics/events",
        response_model=AnalyticsEventRecord,
        status_code=status.HTTP_201_CREATED,
        tags=["analytics events"],
        summary="Store one validated analytics event",
    )
    def ingest_event(event: AnalyticsEventCreate, request: Request) -> AnalyticsEventRecord:
        repository = EventRepository(request.app.state.database_path)
        try:
            return repository.insert(event)
        except sqlite3.IntegrityError as error:
            # Database error text can contain implementation details. Keep the
            # response generic and expose only the expected conflict status.
            raise HTTPException(status_code=409, detail="Analytics event conflicts with existing data.") from error
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    @app.get(
        "/api/analytics/overview",
        response_model=AnalyticsOverviewResponse,
        tags=["analytics indicators"],
        summary="Return aggregate visits, article views, searches and sessions",
    )
    def analytics_overview(
        request: Request,
        start_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        end_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
    ) -> AnalyticsOverviewResponse:
        _validate_period(start_date, end_date)
        try:
            return AnalyticsRepository(request.app.state.database_path).overview(start_date, end_date)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    @app.get(
        "/api/analytics/popular-articles",
        response_model=PopularArticlesResponse,
        tags=["analytics indicators"],
        summary="Rank articles by recorded article views",
    )
    def popular_articles(
        request: Request,
        start_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        end_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        limit: int = Query(default=10, ge=1, le=100),
    ) -> PopularArticlesResponse:
        _validate_period(start_date, end_date)
        try:
            return AnalyticsRepository(request.app.state.database_path).popular_articles(limit, start_date, end_date)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    @app.get(
        "/api/analytics/popular-categories",
        response_model=PopularCategoriesResponse,
        tags=["analytics indicators"],
        summary="Rank categories by recorded category clicks",
    )
    def popular_categories(
        request: Request,
        start_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        end_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        limit: int = Query(default=10, ge=1, le=100),
    ) -> PopularCategoriesResponse:
        _validate_period(start_date, end_date)
        try:
            return AnalyticsRepository(request.app.state.database_path).popular_categories(limit, start_date, end_date)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    @app.get(
        "/api/analytics/recommendations",
        response_model=RecommendationsResponse,
        tags=["analytics indicators"],
        summary="Return recommendation impressions, matched clicks and CTR",
    )
    def recommendations_analytics(
        request: Request,
        start_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        end_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
    ) -> RecommendationsResponse:
        _validate_period(start_date, end_date)
        try:
            return AnalyticsRepository(request.app.state.database_path).recommendations(start_date, end_date)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    @app.get(
        "/api/analytics/agent-feedback",
        response_model=AgentFeedbackResponse,
        tags=["analytics indicators"],
        summary="Return user ratings of the LLM agent (useful / not useful) and satisfaction",
    )
    def agent_feedback_analytics(
        request: Request,
        start_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
        end_date: date | None = Query(default=None, description="Inclusive UTC calendar date."),
    ) -> AgentFeedbackResponse:
        _validate_period(start_date, end_date)
        try:
            return AnalyticsRepository(request.app.state.database_path).agent_feedback(start_date, end_date)
        except (OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=503, detail="Analytics database is unavailable.") from error

    return app


def _validate_period(start_date: date | None, end_date: date | None) -> None:
    if start_date is not None and end_date is not None and start_date > end_date:
        raise HTTPException(status_code=422, detail="start_date must be before or equal to end_date.")


app = create_app()
