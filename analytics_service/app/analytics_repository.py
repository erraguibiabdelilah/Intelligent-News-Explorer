from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .database import database_connection


class AnalyticsRepository:
    """Read aggregate indicators from stored, non-demo events only."""

    def __init__(self, database_path: str | Path):
        self.database_path = Path(database_path)

    def overview(self, start_date: date | None = None, end_date: date | None = None) -> dict[str, Any]:
        where, parameters = _filters(start_date, end_date)
        with database_connection(self.database_path) as connection:
            row = connection.execute(
                f"""WITH filtered_events AS (
                    SELECT * FROM analytics_events WHERE {where}
                )
                SELECT
                    COUNT(*) AS recorded_events,
                    COALESCE(SUM(event_type = 'page_view'), 0) AS visits,
                    COALESCE(SUM(event_type = 'article_view'), 0) AS article_views,
                    COALESCE(SUM(event_type = 'search'), 0) AS searches,
                    COUNT(DISTINCT session_id) AS distinct_sessions
                FROM filtered_events""",
                parameters,
            ).fetchone()
        return _period(start_date, end_date) | dict(row)

    def popular_articles(
        self, limit: int = 10, start_date: date | None = None, end_date: date | None = None,
    ) -> dict[str, Any]:
        where, parameters = _filters(start_date, end_date)
        with database_connection(self.database_path) as connection:
            rows = connection.execute(
                f"""SELECT article_id, COUNT(*) AS views,
                           CASE
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') = 'demo' ELSE 0 END) = COUNT(*) THEN 'demo'
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') = 'real' ELSE 0 END) = COUNT(*) THEN 'real'
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') IN ('demo', 'real') ELSE 0 END) > 0 THEN 'mixed'
                             ELSE 'unknown'
                           END AS content_mode
                    FROM analytics_events
                    WHERE {where} AND event_type = 'article_view' AND article_id IS NOT NULL
                    GROUP BY article_id
                    ORDER BY views DESC, article_id ASC
                    LIMIT ?""",
                (*parameters, limit),
            ).fetchall()
        return _period(start_date, end_date) | {"items": [dict(row) for row in rows]}

    def popular_categories(
        self, limit: int = 10, start_date: date | None = None, end_date: date | None = None,
    ) -> dict[str, Any]:
        where, parameters = _filters(start_date, end_date)
        with database_connection(self.database_path) as connection:
            rows = connection.execute(
                f"""SELECT category_id, COUNT(*) AS clicks
                    FROM analytics_events
                    WHERE {where} AND event_type = 'category_click' AND category_id IS NOT NULL
                    GROUP BY category_id
                    ORDER BY clicks DESC, category_id ASC
                    LIMIT ?""",
                (*parameters, limit),
            ).fetchall()
        return _period(start_date, end_date) | {"items": [dict(row) for row in rows]}

    def recommendations(self, start_date: date | None = None, end_date: date | None = None) -> dict[str, Any]:
        where, parameters = _filters(start_date, end_date)
        with database_connection(self.database_path) as connection:
            totals = connection.execute(
                f"""WITH filtered_events AS (
                    SELECT * FROM analytics_events WHERE {where}
                ), impressions AS (
                    SELECT session_id, recommendation_id, article_id, metadata_json
                    FROM filtered_events WHERE event_type = 'recommendation_impression'
                ), matched_clicks AS (
                    SELECT clicks.article_id, clicks.session_id, clicks.recommendation_id
                    FROM filtered_events AS clicks
                    INNER JOIN impressions
                      ON impressions.session_id = clicks.session_id
                     AND impressions.recommendation_id = clicks.recommendation_id
                     AND impressions.article_id = clicks.article_id
                    WHERE clicks.event_type = 'recommendation_click'
                )
                SELECT
                    (SELECT COUNT(*) FROM impressions) AS impressions,
                    (SELECT COUNT(*) FROM matched_clicks) AS clicks""",
                parameters,
            ).fetchone()
            by_article = connection.execute(
                f"""WITH filtered_events AS (
                    SELECT * FROM analytics_events WHERE {where}
                ), impressions AS (
                    SELECT session_id, recommendation_id, article_id, metadata_json
                    FROM filtered_events WHERE event_type = 'recommendation_impression'
                ), article_impressions AS (
                    SELECT article_id, COUNT(*) AS impressions,
                           CASE
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') = 'demo' ELSE 0 END) = COUNT(*) THEN 'demo'
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') = 'real' ELSE 0 END) = COUNT(*) THEN 'real'
                             WHEN SUM(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.content_mode') IN ('demo', 'real') ELSE 0 END) > 0 THEN 'mixed'
                             ELSE 'unknown'
                           END AS content_mode
                    FROM impressions GROUP BY article_id
                ), article_clicks AS (
                    SELECT clicks.article_id, COUNT(*) AS clicks
                    FROM filtered_events AS clicks
                    INNER JOIN impressions
                      ON impressions.session_id = clicks.session_id
                     AND impressions.recommendation_id = clicks.recommendation_id
                     AND impressions.article_id = clicks.article_id
                    WHERE clicks.event_type = 'recommendation_click'
                    GROUP BY clicks.article_id
                )
                SELECT article_impressions.article_id, article_impressions.impressions,
                       COALESCE(article_clicks.clicks, 0) AS clicks, article_impressions.content_mode
                FROM article_impressions
                LEFT JOIN article_clicks USING (article_id)
                ORDER BY article_impressions.impressions DESC, article_impressions.article_id ASC""",
                parameters,
            ).fetchall()

        impressions = totals["impressions"]
        clicks = totals["clicks"]
        return _period(start_date, end_date) | {
            "impressions": impressions,
            "clicks": clicks,
            "ctr_percent": _ctr(clicks, impressions),
            "by_article": [
                {
                    **dict(row),
                    "ctr_percent": _ctr(row["clicks"], row["impressions"]),
                }
                for row in by_article
            ],
        }

    def agent_feedback(self, start_date: date | None = None, end_date: date | None = None) -> dict[str, Any]:
        where, parameters = _filters(start_date, end_date)
        with database_connection(self.database_path) as connection:
            row = connection.execute(
                f"""SELECT
                    COALESCE(SUM(json_extract(metadata_json, '$.rating') = 'useful'), 0) AS useful,
                    COALESCE(SUM(json_extract(metadata_json, '$.rating') = 'not_useful'), 0) AS not_useful
                FROM analytics_events
                WHERE {where} AND event_type = 'agent_feedback' AND json_valid(metadata_json)""",
                parameters,
            ).fetchone()
        useful, not_useful = row["useful"], row["not_useful"]
        total = useful + not_useful
        return _period(start_date, end_date) | {
            "useful": useful,
            "not_useful": not_useful,
            "total": total,
            "satisfaction_percent": round(useful * 100.0 / total, 2) if total else 0.0,
        }


def _filters(start_date: date | None, end_date: date | None) -> tuple[str, tuple[str, ...]]:
    conditions = [
        "COALESCE(CASE WHEN json_valid(metadata_json) THEN json_extract(metadata_json, '$.data_mode') END, '') != 'demo'"
    ]
    parameters: list[str] = []
    if start_date is not None:
        conditions.append("timestamp >= ?")
        parameters.append(f"{start_date.isoformat()}T00:00:00Z")
    if end_date is not None:
        conditions.append("timestamp < ?")
        parameters.append(f"{(end_date + timedelta(days=1)).isoformat()}T00:00:00Z")
    return " AND ".join(conditions), tuple(parameters)


def _period(start_date: date | None, end_date: date | None) -> dict[str, str | None]:
    return {"start_date": start_date.isoformat() if start_date else None,
            "end_date": end_date.isoformat() if end_date else None}


def _ctr(clicks: int, impressions: int) -> float:
    return round(clicks * 100.0 / impressions, 2) if impressions else 0.0
