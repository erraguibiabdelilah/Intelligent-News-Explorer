# Brancher le frontend (M3) sur le backend (M2)

Testé le 21/12/2026 : API réelle sur le port 8001 + frontend Vite sur 5173, navigateur réel.

## 1. Lancer
```powershell
# terminal 1 : Ollama (pour les résumés LLM)
$env:OLLAMA_MODELS = "D:\ollama\models"; D:\Ollama\ollama.exe serve
# terminal 2 : API
cd backend; .\.venv\Scripts\python -m uvicorn main:app --port 8001
# terminal 3 : frontend
cd erraguibi_repo\frontend; npm ci; npm run dev
```

## 2. `frontend/.env.local` (non versionné)
```
VITE_ANALYTICS_API_URL=http://127.0.0.1:8001/analytics
VITE_RECOMMENDATION_PROVIDER=ml
VITE_PRESS_REVIEW_PROVIDER=api
VITE_ARTICLES_PROVIDER=api
VITE_ML_API_URL=/ml-api
ML_API_PROXY_TARGET=http://127.0.0.1:8001
```
`VITE_ANALYTICS_API_URL` pointe vers le module Analytics monté dans notre API (le port 8000 n'héberge pas Analytics sur la machine d'Ibtissam).

## 3. Ce qui marche sans rien changer au frontend
`POST /api/recommendations` et `GET /api/articles/{id}/similar` correspondent déjà au contrat attendu par `mlRecommendationProvider.ts`. Les événements du frontend (`page_view`, `profile_update`, `recommendation_impression`, `digest_generated`) arrivent bien dans `/analytics`.

## 4. Revue de presse : modifications de 2 fichiers (déjà dans la branche)
Le commit « frontend » de la branche `feature/backend-agent-m2` ajoute un mode `api` à `pressReviewService.ts` (appel de `POST /api/press-review`) et adapte `PressReviewPage.tsx` : pas de date ni de bouton « Consulter » inventés, libellés « démo » remplacés, `content_mode: 'real'`. Sans `VITE_PRESS_REVIEW_PROVIDER=api`, le comportement d'origine (démo) est conservé.

## 5. À savoir
- Un résumé LLM prend ~10 s par article : 5 articles ≈ 45 s. Délai du client : 180 s. `resume_llm: false` donne une revue instantanée (1re phrase de l'article).
- Les dates sont ignorées (AG News n'a pas de dates) ; articles sans image ni source autre que « AG News ».
- `npm run test:frontend` échoue sous Node 25 (`ERR_MODULE_NOT_FOUND` sur des imports sans extension) avec ou sans ces modifications : problème préexistant à voir avec Irafan.

## Évaluation de l'agent par l'utilisateur (énoncé §3.1)

L'énoncé demande que « lancement, appel d'outil, évaluation par l'utilisateur » alimentent Web Analytics. Les deux premiers l'étaient déjà ; l'évaluation ajoute :

- **Service Analytics** (commit « analytics » de la branche) : nouveau type d'événement `agent_feedback` (`metadata.rating` = `useful` ou `not_useful`), indicateur `GET /api/analytics/agent-feedback` (utile, pas utile, total, satisfaction en %). Le schéma SQLite passe en version 2 : au démarrage, une base existante en version 1 est migrée automatiquement (la table est reconstruite, les événements sont conservés).
- **Frontend** (commit « frontend » de la branche) : boutons « Utile / Pas utile » sous la revue de presse (mode API seulement), qui envoient l'événement avec le `request_id` de l'exécution ; carte « Satisfaction agent » sur le dashboard (affichée seulement si le service l'expose).
- **Backend** : `POST /api/agent/feedback` pour les clients qui n'utilisent pas le frontend ; `request_id` ajouté à la réponse de `/api/press-review`.

Ordre : fusionner la branche, redémarrer le service Analytics (la migration se fait au démarrage), puis le frontend.

## Explorer branché sur le corpus AG News
Avec `VITE_ARTICLES_PROVIDER=api`, la page Explorer lit les 119 817 articles via `GET /api/articles` (recherche serveur : `mode=all` pour tous les mots, `mode=phrase` pour l'expression exacte ; filtre par catégorie ; pagination). Le panneau de détail affiche les articles similaires TF-IDF (`GET /api/articles/{id}/similar`) et le dashboard Analytics affiche le titre des articles du corpus. Le corpus n'a ni date ni source structurée : les filtres de source et de date et le tri par date sont masqués dans ce mode, la source est déduite du texte (« Reuters - … »). Sans cette variable, les articles de démonstration restent affichés.
