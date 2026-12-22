# Backend — Intelligent News Explorer (M2)

API REST FastAPI + agent de veille local (Ollama). Les modèles ML sont ceux de M1 (`../ml`, lus sans modification) et le service Analytics est celui de `../analytics_service`.

## Lancer

```powershell
cd backend
.\.venv\Scripts\python -m uvicorn main:app --port 8001      # API : http://127.0.0.1:8001/docs
$env:OLLAMA_MODELS = "D:\ollama\models"; D:\Ollama\ollama.exe serve   # modèle qwen2.5:1.5b
.\.venv\Scripts\python -m pytest tests -q                   # 11 tests, sans Ollama
.\.venv\Scripts\python evaluation.py                        # 10 scénarios de l'agent (Ollama requis)
.\.venv\Scripts\python experiments.py                       # prompts x températures, classique/LLM/hybride
```

Sans Ollama l'API reste utilisable : l'agent bascule sur son plan par règles et sur des résumés extractifs.

## Routes

| Route | Rôle |
|---|---|
| `GET /api/articles`, `/api/articles/{id}`, `/api/articles/{id}/similar` | catalogue (119 817 articles), pagination, filtres, similaires |
| `POST /api/classify` | catégorie d'un texte anglais (World, Sports, Business, Sci/Tech) |
| `POST /api/recommendations` | recommandations TF-IDF ou Word2Vec |
| `POST /api/agent` | question en langage naturel : l'agent choisit un outil, résume, cite les IDs |
| `POST /api/digest` | revue de presse par thème : `sections[{theme, texte, source_ids, items}]` |
| `POST /api/press-review` | revue de presse au format de la page « Revue de presse » du frontend (`{categories, articleLimit}` → `sections[{category, articles}]`) |
| `POST /api/agent/feedback` | évaluation de l'utilisateur sur une réponse de l'agent (`{request_id, rating: useful \| not_useful, comment?}`) : écrite dans le journal et envoyée à Analytics (événement `agent_feedback`). Le `request_id` est renvoyé par `/api/agent` et `/api/press-review` |
| `GET /api/agent/journal` | journal des étapes et appels d'outils (JSONL dans `data/agent_log.jsonl`) |
| `GET /api/profiles` | profils d'intérêt de test |
| `/analytics/...` | module Analytics de M1/M3 monté tel quel (`/analytics/api/analytics/events`, `/overview`, …) |

Le contrat complet est figé dans `openapi.json`.

## Brancher le frontend (voir `INTEGRATION_FRONTEND.md`)

Recommandations et articles similaires : aucune modification du frontend, seulement `VITE_RECOMMENDATION_PROVIDER=ml` et `ML_API_PROXY_TARGET=http://127.0.0.1:8001`. Revue de presse : mode `api` ajouté au frontend (voir `INTEGRATION_FRONTEND.md`).

## Agent : ce qui est garanti par le code (pas par le modèle)

- Refus des demandes hors périmètre (liste de mots-clés) ; message de précision si aucun sujet.
- Arguments des outils validés ; plan du modèle rejeté s'il ne contient qu'un nom de catégorie ; catégories fixées par des règles.
- Les IDs, titres et catégories viennent toujours du catalogue ; seuil de similarité minimal.
- Résumé du modèle rejeté (remplacé par la 1re phrase de l'article) s'il est vide, trop long ou contient un nombre absent de la source.
- Ollama arrêté ou lent : plan par règles + résumés extractifs ; l'analytics ne fait jamais échouer une requête.
- Événements Analytics : `search` ou `digest_generated`, puis un `recommendation_impression` par article (outils et modèle dans `metadata`).

## Variables d'environnement

`OLLAMA_URL`, `OLLAMA_MODEL` (qwen2.5:1.5b), `OLLAMA_TIMEOUT` (120 s), `AGENT_JOURNAL`, `ML_ROOT`, `ANALYTICS_DB_PATH`, `ANALYTICS_URL` (service externe au lieu du module monté), `ANALYTICS_ENABLED=0`.

## Limites connues

- `qwen2.5:1.5b` n'appelle pas toujours les outils : en pratique les classifications sont planifiées par le modèle, les recherches par les règles.
- Détection du périmètre par mots-clés : une question d'actualité sans ces mots est refusée.
- Pas d'événement « évaluation par l'utilisateur » : le service Analytics n'a pas ce type d'événement.
- Corpus historique AG News : l'agent ne connaît pas l'actualité récente.
