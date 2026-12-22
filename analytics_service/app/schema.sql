CREATE TABLE IF NOT EXISTS analytics_events (
    event_id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL CHECK (length(trim(session_id)) BETWEEN 1 AND 128),
    event_type TEXT NOT NULL CHECK (event_type IN (
        'page_view',
        'article_view',
        'category_click',
        'category_view',
        'recommendation_impression',
        'recommendation_click',
        'search',
        'profile_update',
        'digest_generated',
        'agent_feedback'
    )),
    timestamp TEXT NOT NULL CHECK (length(trim(timestamp)) > 0),
    article_id TEXT CHECK (article_id IS NULL OR length(trim(article_id)) > 0),
    category_id TEXT CHECK (category_id IS NULL OR category_id IN (
        'World', 'Sports', 'Business', 'Sci/Tech'
    )),
    recommendation_id TEXT CHECK (recommendation_id IS NULL OR length(trim(recommendation_id)) > 0),
    page_path TEXT CHECK (page_path IS NULL OR length(trim(page_path)) > 0),
    metadata_json TEXT CHECK (metadata_json IS NULL OR length(metadata_json) > 0),
    CHECK (event_type != 'page_view' OR page_path IS NOT NULL),
    CHECK (event_type != 'article_view' OR article_id IS NOT NULL),
    CHECK (event_type NOT IN ('category_click', 'category_view') OR category_id IS NOT NULL),
    CHECK (event_type NOT IN ('recommendation_impression', 'recommendation_click')
        OR (article_id IS NOT NULL AND recommendation_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_analytics_session_timestamp
    ON analytics_events (session_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_type_timestamp
    ON analytics_events (event_type, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_article_timestamp
    ON analytics_events (article_id, timestamp DESC)
    WHERE article_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_analytics_category_timestamp
    ON analytics_events (category_id, timestamp DESC)
    WHERE category_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_analytics_recommendation_id
    ON analytics_events (session_id, recommendation_id)
    WHERE recommendation_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_recommendation_event_once
    ON analytics_events (session_id, recommendation_id, event_type)
    WHERE event_type IN ('recommendation_impression', 'recommendation_click');

CREATE TRIGGER IF NOT EXISTS trg_recommendation_click_requires_impression
BEFORE INSERT ON analytics_events
WHEN NEW.event_type = 'recommendation_click'
 AND NOT EXISTS (
    SELECT 1
    FROM analytics_events AS impression
    WHERE impression.session_id = NEW.session_id
      AND impression.recommendation_id = NEW.recommendation_id
      AND impression.article_id = NEW.article_id
      AND impression.event_type = 'recommendation_impression'
 )
BEGIN
    SELECT RAISE(ABORT, 'recommendation click requires a matching impression');
END;
