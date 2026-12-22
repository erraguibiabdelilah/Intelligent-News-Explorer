"""Pont entre l'API et le moteur ML d'Erraguibi (M1).

Le moteur reste dans son dossier : on ne le copie pas et on ne le modifie pas.
Le chemin peut être changé avec la variable d'environnement ML_ROOT.
"""
import json
import os
import sys
from pathlib import Path

import nltk

BACKEND_DIR = Path(__file__).resolve().parent
# Dépôt du groupe : backend/ et ml/ sont voisins ; ancienne copie locale : ../erraguibi_repo/ml.
_DEFAULT_ML = next((p for p in (BACKEND_DIR.parent / "ml", BACKEND_DIR.parent / "erraguibi_repo" / "ml") if p.is_dir()),
                   BACKEND_DIR.parent / "ml")
ML_ROOT = Path(os.getenv("ML_ROOT", _DEFAULT_ML)).resolve()

# Les ressources NLTK sont sur D: ; à déclarer avant d'importer le moteur.
nltk.data.path.insert(0, str(BACKEND_DIR / "nltk_data"))
sys.path.insert(0, str(ML_ROOT.parent))

from ml import ml_engine  # noqa: E402


def load() -> None:
    """Charge le catalogue, les modèles et les vecteurs (une fois, au démarrage)."""
    ml_engine.initialize(ML_ROOT)


def _records(frame) -> list[dict]:
    return json.loads(frame.to_json(orient="records", force_ascii=False))


def classify_article(text: str) -> str:
    return ml_engine.classify_article(text)


def recommend_articles(interests, categories_filter=None, top_k=5, method="tfidf") -> list[dict]:
    frame = ml_engine.recommend_articles(interests, categories_filter or None, top_k, method)
    return _records(frame)


def similar_articles(article_id: str, top_k=5, method="tfidf") -> list[dict]:
    return _records(ml_engine.get_similar_articles(article_id, top_k, method))


def get_article(article_id: str) -> dict | None:
    position = ml_engine.id_to_pos.get(article_id)
    if position is None:
        return None
    return _records(ml_engine.catalog.iloc[[position]])[0]


def list_articles(page=1, page_size=20, category=None, q=None, mode="phrase") -> tuple[int, list[dict]]:
    """mode="phrase" : l'expression exacte ; mode="all" : chaque mot, dans n'importe quel ordre."""
    frame = ml_engine.catalog
    if category:
        frame = frame[frame["category"] == category]
    if q:
        terms = q.split() if mode == "all" else [q]
        text = frame["title"] + " " + frame["description"]
        mask = None
        for term in terms:
            found = text.str.contains(term, case=False, regex=False)
            mask = found if mask is None else mask & found
        frame = frame[mask]
    start = (page - 1) * page_size
    return len(frame), _records(frame.iloc[start:start + page_size])
