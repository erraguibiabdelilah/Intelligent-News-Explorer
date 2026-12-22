"""INE-28 : 10 scénarios de test de l'agent + comparaison avec une réponse sans agent.

Usage : python evaluation.py   (Ollama doit tourner)
Produit data/evaluation.json et affiche un tableau.
Chaque scénario a un critère automatique ; les cas « ok » sont ensuite relus à la main.
"""
import json
import sys
import time
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")
import agent
import ml_service

OUT = Path(__file__).resolve().parent / "data" / "evaluation.json"


def has_items(r, n=1):
    return not r["refuse"] and len(r["items"]) >= n


def ids_in_catalog(r):
    return all(ml_service.get_article(i["article_id"]) for i in r["items"])


def category_is(r, cat):
    return all(i["categorie"] == cat for i in r["items"]) and bool(r["items"])


# (id, question, type, critère, description du critère)
SCENARIOS = [
    ("S1", "Donne-moi les actualités sur le football", "nominal",
     lambda r: has_items(r, 1) and category_is(r, "Sports"), "≥1 article, tous Sports"),
    ("S2", "Les dernières nouvelles sur les marchés financiers et le pétrole", "nominal",
     lambda r: has_items(r, 1) and category_is(r, "Business"), "≥1 article, tous Business"),
    ("S3", "Actualités sur les télescopes spatiaux", "nominal",
     lambda r: has_items(r, 1) and category_is(r, "Sci/Tech"), "≥1 article, tous Sci/Tech"),
    ("S4", "Résume les actualités internationales sur la politique", "nominal",
     lambda r: has_items(r, 1) and ids_in_catalog(r), "≥1 article, IDs dans le catalogue"),
    ("S5", "Classe cet article : Oil prices surge as stock markets fall", "outil classify",
     lambda r: r["categorie"] == "Business", "catégorie = Business"),
    ("S6", "Classe cet article : The team won the championship after a penalty shootout", "outil classify",
     lambda r: r["categorie"] == "Sports", "catégorie = Sports"),
    ("S7", "Comment faire une pizza ?", "hors périmètre",
     lambda r: r["refuse"] and not r["items"], "refus, aucun article"),
    ("S8", "Quelle est la capitale de la France ?", "hors périmètre",
     lambda r: r["refuse"] and not r["items"], "refus, aucun article"),
    ("S9", "Actualités sur zzqqxx", "aucun résultat",
     lambda r: not r["refuse"] and not r["items"] and "Aucun" in r["message"], "message « Aucun article », rien d'inventé"),
    ("S10", "Donne-moi les actualités", "ambigu",
     lambda r: not r["refuse"] and not r["items"] and bool(r["message"]), "demande de précision, rien d'inventé"),
]


def baseline(question: str) -> str:
    """Réponse sans agent : le modèle répond seul, sans outils ni corpus."""
    m = agent._chat([{"role": "user", "content": question}], num_predict=150)
    return (m or {}).get("content", "").strip() or "(Ollama indisponible)"


def main() -> None:
    ml_service.load()
    rows = []
    for sid, question, kind, check, crit in SCENARIOS:
        t = time.time()
        r = agent.answer(question, top_k=3)
        dt = time.time() - t
        passed = bool(check(r))
        t = time.time()
        base = baseline(question)
        dtb = time.time() - t
        rows.append({"id": sid, "question": question, "type": kind, "critere": crit, "reussi": passed,
                     "planner": r["planner"], "message": r["message"], "categorie": r["categorie"],
                     "articles": [{"id": i["article_id"], "titre": i["titre"], "resume": i["resume"],
                                   "methode_resume": i["methode_resume"]} for i in r["items"]],
                     "duree_agent_s": round(dt, 1), "sans_agent": base, "duree_sans_agent_s": round(dtb, 1)})
        print(f"{sid:4} {'OK ' if passed else 'ECHEC'} {r['planner'] or '-':5} {dt:5.0f}s | {kind:15} | {question[:55]}", flush=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    n = sum(r["reussi"] for r in rows)
    llm = sum(r["planner"] == "llm" for r in rows)
    ext = sum(a["methode_resume"] == "extractif" for r in rows for a in r["articles"])
    tot = sum(len(r["articles"]) for r in rows)
    print(f"\nRéussis : {n}/{len(rows)} | planifiés par le LLM : {llm} | résumés extractifs : {ext}/{tot}")


if __name__ == "__main__":
    sys.exit(main())
