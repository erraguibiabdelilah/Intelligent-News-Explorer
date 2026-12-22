"""Tests du backend (INE-17 à INE-27). Ne nécessitent pas Ollama : le modèle est remplacé par un faux."""
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
(HERE / ".pip_tmp").mkdir(exist_ok=True)  # dossier temporaire local (ignoré par git)
TMP = Path(tempfile.mkdtemp(dir=HERE / ".pip_tmp"))
os.environ["AGENT_JOURNAL"] = str(TMP / "journal.jsonl")
os.environ["ANALYTICS_DB_PATH"] = str(TMP / "analytics.db")

import pytest
from fastapi.testclient import TestClient

import agent
from main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def no_llm(monkeypatch):
    """Ollama indisponible : l'agent doit continuer avec ses plans et résumés de secours."""
    monkeypatch.setattr(agent, "_chat", lambda *a, **k: None)


def test_articles_et_404(client):
    page = client.get("/api/articles", params={"category": "Sports", "page_size": 5}).json()
    assert page["total"] > 1000 and len(page["items"]) == 5
    assert all(a["category"] == "Sports" for a in page["items"])
    assert client.get("/api/articles/ag_inexistant").status_code == 404


def test_recherche_tous_les_mots_ou_expression(client):
    tous = client.get("/api/articles", params={"q": "oil prices", "mode": "all", "page_size": 50}).json()
    phrase = client.get("/api/articles", params={"q": "oil prices", "page_size": 50}).json()
    assert tous["total"] >= phrase["total"] > 0  # « tous les mots » est plus large que l'expression exacte
    for a in tous["items"]:
        texte = f"{a['title']} {a['description']}".lower()
        assert "oil" in texte and "prices" in texte
    assert client.get("/api/articles", params={"q": "oil", "mode": "fuzzy"}).status_code == 422


def test_classification(client):
    assert client.post("/api/classify", json={"text": "Oil prices surge as stock markets fall"}).json()["category"] == "Business"
    assert client.post("/api/classify", json={"text": "12345 !!!"}).status_code == 400


def test_recommandations_valident_les_entrees(client):
    ok = client.post("/api/recommendations", json={"interests": ["football"], "top_k": 3}).json()
    assert len(ok) == 3 and all(r["id"].startswith("ag_") for r in ok)
    assert client.post("/api/recommendations", json={"interests": [], "top_k": 3}).status_code == 422
    assert client.post("/api/recommendations", json={"interests": ["x"], "top_k": 99}).status_code == 422


def test_garde_fou_hors_perimetre(client, no_llm):
    for question in ("Comment faire une pizza ?", "Quelle est la capitale de la France ?"):
        r = client.post("/api/agent", json={"question": question}).json()
        assert r["refuse"] and r["items"] == []


def test_aucun_resultat_rien_invente(client, no_llm):
    r = client.post("/api/agent", json={"question": "Actualités sur zzqqxx"}).json()
    assert not r["refuse"] and r["items"] == [] and "Aucun" in r["message"]


def test_ollama_en_panne_ids_du_catalogue(client, no_llm):
    r = client.post("/api/agent", json={"question": "Donne-moi les actualités sur le football", "top_k": 3}).json()
    assert r["planner"] == "rules" and len(r["items"]) == 3
    for item in r["items"]:
        assert client.get(f"/api/articles/{item['article_id']}").status_code == 200  # ID réel
        assert item["methode_resume"] == "extractif" and item["categorie"] == "Sports"


def test_resume_infidele_est_remplace(monkeypatch):
    monkeypatch.setattr(agent, "_chat", lambda *a, **k: {"content": "The club paid 999 million dollars."})
    article = {"id": "ag_x", "title": "Club wins", "description": "The club won the cup. Fans celebrated.", "category": "Sports"}
    summary, method = agent.summarize("t", article, "en", 0.0)
    assert method == "extractif" and "999" not in summary


def test_plan_llm_avec_sujet_generique_est_rejete(monkeypatch):
    call = {"function": {"name": "recommend_articles", "arguments": {"interests": ["World"], "categories": ["World"]}}}
    monkeypatch.setattr(agent, "_chat", lambda *a, **k: {"tool_calls": [call]})
    monkeypatch.setattr(agent, "_translate", lambda t: "international politics")
    plan, planner = agent._plan("Résume les actualités internationales sur la politique")
    assert planner == "rules" and plan["interests"] == ["international politics"]


def test_digest_sections_et_evenements(client, no_llm):
    r = client.post("/api/digest", json={"profil": "t", "interests": ["space telescope"], "top_k": 3,
                                          "session_id": "pytest"}).json()
    assert r["sections"] and set(r["sections"][0]) == {"theme", "texte", "source_ids", "items"}
    assert r["sections"][0]["source_ids"] == [i["article_id"] for i in r["sections"][0]["items"]]
    overview = client.get("/analytics/api/analytics/overview").json()
    assert overview["recorded_events"] >= 4  # 1 digest_generated + 3 impressions


def test_journal(client, no_llm):
    client.post("/api/agent", json={"question": "Comment faire une pizza ?"})
    steps = {e["step"] for e in client.get("/api/agent/journal", params={"limit": 20}).json()}
    assert {"request", "refusal"} <= steps


def test_press_review_format_frontend(client):
    r = client.post("/api/press-review", json={"categories": ["World", "Sports"], "articleLimit": 5, "resume_llm": False})
    assert r.status_code == 200
    review = r.json()
    assert [s["category"] for s in review["sections"]] == ["World", "Sports"]
    assert sum(len(s["articles"]) for s in review["sections"]) == 5
    for section in review["sections"]:
        for a in section["articles"]:
            assert a["category"] == section["category"] and a["source"] == "AG News"
            assert client.get(f"/api/articles/{a['id']}").status_code == 200  # ID réel du catalogue
    assert client.post("/api/press-review", json={"categories": [], "articleLimit": 5}).status_code == 422
    assert client.post("/api/press-review", json={"categories": ["Sports"], "articleLimit": 99}).status_code == 422


def test_evaluation_utilisateur_de_l_agent(client):
    """L'énoncé §3.1 : l'évaluation par l'utilisateur alimente Web Analytics (événement agent_feedback)."""
    review = client.post("/api/press-review", json={"categories": ["Sports"], "articleLimit": 2,
                                                    "resume_llm": False, "session_id": "fb-test"}).json()
    request_id = review["request_id"]
    assert request_id
    for rating in ("useful", "useful", "not_useful"):
        r = client.post("/api/agent/feedback", json={"request_id": request_id, "rating": rating,
                                                     "session_id": "fb-test", "comment": "ok"})
        assert r.status_code == 200 and r.json() == {"request_id": request_id, "rating": rating, "recorded": True}
    assert client.post("/api/agent/feedback", json={"request_id": request_id, "rating": "bof"}).status_code == 422
    assert client.post("/api/agent/feedback", json={"rating": "useful"}).status_code == 422

    summary = client.get("/analytics/api/analytics/agent-feedback").json()
    assert (summary["useful"], summary["not_useful"], summary["total"]) == (2, 1, 3)
    steps = [e for e in client.get("/api/agent/journal", params={"limit": 50}).json()
             if e["request_id"] == request_id and e["step"] == "user_feedback"]
    assert len(steps) == 3
