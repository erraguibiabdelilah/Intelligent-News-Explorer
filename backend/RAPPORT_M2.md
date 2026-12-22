# Rapport M2 — agent de veille (résultats mesurés le 21/12/2026)

Modèle : qwen2.5:1.5b (Ollama, local, CPU). Corpus : AG News (119 817 articles). Données brutes : `data/evaluation.json`, `data/experiments.json`.

## 1. Évaluation de l'agent (INE-41) — 10 scénarios
10/10 réussis selon le critère automatique de `evaluation.py` (nominal ×4, classification ×2, hors périmètre ×2, aucun résultat, ambigu). Le LLM planifie les 2 classifications ; les 6 autres cas passent par le plan par règles. Durées : 1 à 62 s. Premier essai : 9/10 ; S3 et S4 corrigés en rejetant les plans du modèle qui ne contiennent qu'un nom de catégorie.
Sans agent (même modèle) : refus ou réponse hors sujet sur les 4 demandes d'actualités, recette de pizza fournie, aucune source du corpus citée.

## 2. Prompts × températures (INE-42) — 3 prompts, 3 températures, 4 articles
| Prompt | T | Fidélité (mots) | Acceptés par le garde-fou | Couverture du titre | Mots | Temps (s) |
|---|---|---|---|---|---|---|
| concis | 0.0 | 0.88 | 100 % | 0.72 | 9 | 2.1 |
| concis | 0.5 | 0.84 | 100 % | 0.61 | 10 | 1.7 |
| concis | 1.0 | 0.83 | 100 % | 0.72 | 15 | 2.1 |
| strict | 0.0 | 0.87 | 100 % | 0.82 | 23 | 3.2 |
| strict | 0.5 | 0.76 | 75 % | 0.62 | 19 | 2.7 |
| strict | 1.0 | 0.71 | 75 % | 0.63 | 17 | 2.5 |
| libre | 0.0 | 0.57 | 50 % | 0.59 | 45 | 5.9 |
| libre | 0.5 | 0.58 | 25 % | 0.66 | 45 | 5.7 |
| libre | 1.0 | 0.41 | 25 % | 0.59 | 62 | 8.5 |

Lecture : un prompt qui laisse le modèle « expliquer » (libre) fait chuter la fidélité et allonge les résumés ; la température élevée dégrade la fidélité. Choix retenu : **prompt « concis », T = 0**. Seulement 4 articles et une seule exécution par cellule : les écarts de couverture entre « concis » et « strict » ne sont pas significatifs. Fidélité = part des mots du résumé présents dans la source (approximation, pas un jugement humain).

## 3. Classique / LLM seul / hybride (INE-43) — 5 profils, 3 articles chacun
| Approche | Catégorie attendue | Sources valides | Fidélité | Latence moy. |
|---|---|---|---|---|
| Classique (TF-IDF + 1re phrase) | 100 % | 100 % | 1.00 (extractif) | 0.1 s |
| LLM seul | 100 % | 0 % (aucun ID fourni) | non mesurable | 11 s |
| Hybride (agent) | 100 % | 100 % | 0.92 | 9 s |

Lecture : le LLM seul ne peut pas citer de source du corpus ; l'hybride apporte des résumés reformulés au prix de ~9 s et d'une fidélité un peu inférieure à l'extractif. « Catégorie attendue » est un indicateur indirect de pertinence : la **Precision@5** par jugement humain reste à produire (INE-22, M1). Cette comparaison est à compléter avec Erraguibi.

## Limites
Petit modèle ; détection du périmètre par mots-clés ; corpus historique ; tests sur peu de profils/articles ; pas d'événement « évaluation utilisateur » dans le service Analytics.
