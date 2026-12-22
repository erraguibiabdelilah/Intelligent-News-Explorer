"""INE-42 (prompts x températures) et INE-43 (classique / LLM seul / hybride).

Usage : python experiments.py   (Ollama doit tourner). Écrit data/experiments.json.
Limites : la fidélité est approchée (part des mots du résumé présents dans la source) et la
pertinence est mesurée par la catégorie attendue du profil, pas par un jugement humain.
"""
import json
import re
import statistics as st
import time
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")
import agent
import ml_service
from profiles import PROFILS

OUT = Path(__file__).resolve().parent / "data" / "experiments.json"
TEMPERATURES = [0.0, 0.5, 1.0]
_WORDS = re.compile(r"[a-z0-9]+")


def title_coverage(summary: str, title: str) -> float:
    """Part des mots significatifs du titre repris dans le résumé (approximation de la pertinence)."""
    words = [w for w in _WORDS.findall(title.lower()) if w not in agent._SHORT and len(w) > 2]
    return sum(w in summary.lower() for w in words) / len(words) if words else 0.0


def experiment_prompts(articles: list[dict]) -> list[dict]:
    rows = []
    for prompt in agent.PROMPTS:
        for temp in TEMPERATURES:
            res = []
            for a in articles:
                source = f"{a['title']}. {a['description']}"
                t = time.time()
                m = agent._chat([{"role": "system", "content": agent.PROMPTS[prompt].format(language="English")},
                                 {"role": "user", "content": source}], temperature=temp, num_predict=90)
                dt = time.time() - t
                s = (m or {}).get("content", "").strip()
                res.append({"grounding": agent.grounding(s, source), "accepted": agent._faithful(s, source),
                            "coverage": title_coverage(s, a["title"]), "words": len(s.split()), "s": dt})
            rows.append({"prompt": prompt, "temperature": temp, "n": len(res),
                         "fidelite_mots": round(st.mean(r["grounding"] for r in res), 2),
                         "acceptes_par_garde_fou": round(st.mean(r["accepted"] for r in res), 2),
                         "couverture_titre": round(st.mean(r["coverage"] for r in res), 2),
                         "mots_moyens": round(st.mean(r["words"] for r in res), 1),
                         "temps_moyen_s": round(st.mean(r["s"] for r in res), 1)})
            print(rows[-1], flush=True)
    return rows


def classic(profile: dict) -> dict:
    t = time.time()
    arts = ml_service.recommend_articles(profile["interets"], profile["categories"], 3)
    summaries = [agent._extractive(a["description"]) for a in arts]
    return {"arts": arts, "summaries": summaries, "s": time.time() - t,
            "fidelity": [agent.grounding(s, f"{a['title']}. {a['description']}") for s, a in zip(summaries, arts)]}


def hybrid(profile: dict) -> dict:
    t = time.time()
    r = agent.digest(profile["nom"], profile["interets"], profile["categories"], 3, session_id="experiments")
    arts = [ml_service.get_article(i["article_id"]) for i in r["items"]]
    return {"arts": arts, "summaries": [i["resume"] for i in r["items"]], "s": time.time() - t,
            "fidelity": [agent.grounding(i["resume"], f"{a['title']}. {a['description']}")
                         for i, a in zip(r["items"], arts)]}


def llm_alone(profile: dict) -> dict:
    t = time.time()
    m = agent._chat([{"role": "user", "content": f"Give me 3 recent news about {', '.join(profile['interets'])}. "
                      "For each, write one line with the article id from the news corpus."}], num_predict=200)
    text = (m or {}).get("content", "")
    ids = re.findall(r"ag_[0-9a-f]{8,}", text)
    lines = [l.strip() for l in text.splitlines() if len(l.strip()) > 20][:3]
    cats = []
    for l in lines:
        try:
            cats.append(ml_service.classify_article(l))
        except ValueError:
            pass
    return {"text": text[:300], "ids": ids, "valid_ids": [i for i in ids if ml_service.get_article(i)],
            "cats": cats, "s": time.time() - t}


def experiment_approaches() -> list[dict]:
    rows = []
    for key, p in PROFILS.items():
        expected = p["categories"][0]
        c, h, l = classic(p), hybrid(p), llm_alone(p)
        for name, r in (("classique", c), ("hybride", h)):
            rows.append({"profil": key, "approche": name, "articles": len(r["arts"]),
                         "categorie_attendue": round(sum(a["category"] == expected for a in r["arts"]) / max(1, len(r["arts"])), 2),
                         "sources_valides": 1.0 if r["arts"] else 0.0,
                         "fidelite_mots": round(st.mean(r["fidelity"]), 2) if r["fidelity"] else 0.0,
                         "latence_s": round(r["s"], 1)})
        rows.append({"profil": key, "approche": "LLM seul", "articles": len(l["cats"]),
                     "categorie_attendue": round(sum(c_ == expected for c_ in l["cats"]) / max(1, len(l["cats"])), 2),
                     "sources_valides": round(len(l["valid_ids"]) / len(l["ids"]), 2) if l["ids"] else 0.0,
                     "ids_donnes": len(l["ids"]), "fidelite_mots": None, "latence_s": round(l["s"], 1)})
        print(rows[-3:], flush=True)
    return rows


def main() -> None:
    ml_service.load()
    articles = [ml_service.recommend_articles(p["interets"], p["categories"], 1)[0] for p in list(PROFILS.values())[:4]]
    result = {"prompts_temperatures": experiment_prompts(articles), "approches": experiment_approaches()}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print("OK ->", OUT)


if __name__ == "__main__":
    main()
