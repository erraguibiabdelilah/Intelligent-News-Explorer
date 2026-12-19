# Frontend ML recommendation adapter

The recommendations screen uses the explicitly selected provider:

- `VITE_RECOMMENDATION_PROVIDER=demo` selects the existing category-matched fictional sample data.
- `VITE_RECOMMENDATION_PROVIDER=ml` selects `MlApiRecommendationProvider`; it requires `VITE_ML_API_URL`. It does not fall back to demo content when the service is missing or unavailable.

For local development, set `VITE_ML_API_URL=/ml-api`. The Vite development server proxies `/ml-api/*` to `ML_API_PROXY_TARGET` (default `http://127.0.0.1:8001`) and strips the `/ml-api` prefix before forwarding. This avoids browser CORS restrictions because the browser talks to Vite on the frontend origin. The proxy is development-only; a deployed frontend needs its own same-origin reverse proxy or an API that supports the deployment origin.

The adapter currently targets only the local example contract in `ml/api_example.py`:

- `POST /api/recommendations`, body `{ interests, categories_filter, top_k, method }`;
- `GET /api/articles/{article_id}/similar?top_k=5&method=tfidf`.

The recommendation request sends the selected category names in `interests` and `categories_filter`, with `top_k: 20` and `method: "tfidf"`. The similar request uses the selected article's original text ID and `top_k=5&method=tfidf`. The response rows are validated as `{ id, title, description, category, similarity }`, matching `ml/api_example.py`'s JSON serialization of the `ml_engine.py` DataFrame. The frontend preserves those IDs and displays only fields returned by ML; it does not attach fictional dates, sources, images, or read times.

`ml/api_example.py` is a local demonstration, not a production backend. The adapter is isolated behind `RecommendationProvider` in `src/services/mlRecommendationProvider.ts`; replace its implementation when Ibtissam documents the backend URL, authentication, request, and response contract. Keep the UI and Analytics event identifiers aligned with the backend's article IDs. `VITE_ANALYTICS_API_URL` and all existing Analytics routes remain separate and unchanged.
