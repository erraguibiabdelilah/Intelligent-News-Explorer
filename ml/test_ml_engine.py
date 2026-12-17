"""Test de fonctionnement local, sans réentraînement."""
from pathlib import Path
import json
import ml_engine

root = Path(__file__).resolve().parent
ml_engine.initialize(root)
query = "football championship"
category = ml_engine.classify_article(query)
assert category in {"World", "Sports", "Business", "Sci/Tech"}
print("Classification :", category)

for method in ("tfidf", "word2vec"):
    results = ml_engine.recommend_articles(["football"], ["Sports"], top_k=5, method=method)
    assert list(results.columns) == ["id", "title", "description", "category", "similarity"]
    assert 1 <= len(results) <= 5
    assert results["category"].eq("Sports").all()
    assert results["similarity"].is_monotonic_decreasing
    print(method, ":", len(results), "recommandations")
    if not results.empty:
        article_id = results.iloc[0]["id"]
        similar = ml_engine.get_similar_articles(article_id, top_k=5, method=method)
        assert 1 <= len(similar) <= 5
        assert not similar["id"].eq(article_id).any()
        print(json.loads(similar.head(1).to_json(orient="records", force_ascii=False)))
print("Tests du moteur terminés.")
