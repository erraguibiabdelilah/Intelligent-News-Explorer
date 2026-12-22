"""Agent de veille : planification -> outils -> vérification -> réponse (INE-23 à INE-27).

Le modèle (Ollama) propose les appels d'outils. S'il n'en propose aucun de valide,
un planificateur par règles prend le relais (champ `planner` de la réponse et du journal).
Les garde-fous sont appliqués par le code, jamais laissés au modèle.
"""
import json
import os
import re
import time
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path

import httpx

import ml_service

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")
TIMEOUT = float(os.getenv("OLLAMA_TIMEOUT", "120"))
JOURNAL = Path(os.getenv("AGENT_JOURNAL", Path(__file__).resolve().parent / "data" / "agent_log.jsonl"))
CATEGORIES = ["World", "Sports", "Business", "Sci/Tech"]
MIN_SIMILARITY = 0.15
MIN_GROUNDING = 0.6  # part minimale des mots du résumé qui doivent venir de la source

SYSTEM = ("You are a news monitoring agent over the AG News corpus. Never answer from memory: "
          "call a tool. Tool arguments must be English keywords.")

TOOLS = [
    {"type": "function", "function": {
        "name": "recommend_articles",
        "description": "Search news articles matching interests.",
        "parameters": {"type": "object", "properties": {
            "interests": {"type": "array", "items": {"type": "string"}},
            "categories": {"type": "array", "items": {"type": "string", "enum": CATEGORIES}},
        }, "required": ["interests"]}}},
    {"type": "function", "function": {
        "name": "classify_article",
        "description": "Predict the category of an English news text.",
        "parameters": {"type": "object", "properties": {"text": {"type": "string"}}, "required": ["text"]}}},
]

# --- Règles (périmètre et plan de secours) ---------------------------------
INTENT = ("actualite", "actu", "nouvelle", "news", "article", "revue", "resume", "info",
          "latest", "digest", "quoi de neuf")
CLASSIFY_INTENT = ("classe", "classifie", "categorie de", "quelle categorie", "classify")
CATEGORY_WORDS = {
    "Sports": ("sport", "football", "tennis", "basket", "olymp"),
    "Business": ("business", "econom", "finance", "bourse", "entreprise", "petrole", "marche"),
    "Sci/Tech": ("scien", "tech", "informatique", "espace", "spatia", "internet", "ordinateur"),
    "World": ("monde", "international", "politique", "guerre", "diploma"),
}
GENERIC = {"world", "sports", "sport", "business", "science", "tech", "technology", "science/tech",
           "sci/tech", "news", "article", "articles", "international", "politics", "economy"}
FILLER = set("donne donnez moi les des de du la le l un une sur dernieres derniers dernier nouvelles nouvelle "
             "actualites actualite actu actus news article articles infos info revue presse resume resumes "
             "resumer je veux voudrais cherche montre quoi neuf about the latest me give show on of in s d "
             "a au aux et en qui que quels quelles sont est".split())


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return text.lower()


def in_scope(question: str) -> bool:
    q = _norm(question)
    return any(re.search(r"\b" + re.escape(w), q) for w in INTENT + CLASSIFY_INTENT)


def rule_categories(question: str) -> list[str]:
    q = _norm(question)
    return [c for c, words in CATEGORY_WORDS.items() if any(re.search(r"\b" + w, q) for w in words)]


# --- Ollama -------------------------------------------------------------------
def _chat(messages, tools=None, temperature=0.0, num_predict=120) -> dict | None:
    """Renvoie le message du modèle, ou None si Ollama est indisponible."""
    body = {"model": OLLAMA_MODEL, "messages": messages, "stream": False, "keep_alive": "30m",
            "options": {"temperature": temperature, "num_predict": num_predict}}
    if tools:
        body["tools"] = tools
    try:
        response = httpx.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=TIMEOUT, trust_env=False)
        response.raise_for_status()
        return response.json()["message"]
    except (httpx.HTTPError, KeyError, ValueError):
        return None


def _translate(topic: str) -> str:
    """Traduit le sujet en anglais (le corpus est en anglais)."""
    message = _chat([
        {"role": "system", "content": "Translate the French words into English. Reply with the translation only."},
        {"role": "user", "content": topic},
    ], num_predict=20)
    text = (message or {}).get("content", "").strip().strip('."\'').split("\n")[0]
    return text if text and len(text) <= 100 else topic


# --- Journal ------------------------------------------------------------------
def log(request_id: str, step: str, **data) -> None:
    JOURNAL.parent.mkdir(parents=True, exist_ok=True)
    entry = {"request_id": request_id, "time": datetime.now(timezone.utc).isoformat(), "step": step, **data}
    with JOURNAL.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def read_journal(limit: int = 50) -> list[dict]:
    if not JOURNAL.exists():
        return []
    lines = JOURNAL.read_text(encoding="utf-8").splitlines()[-limit:]
    return [json.loads(line) for line in lines]


# --- Événements Analytics (INE-31) -------------------------------------------
# Par défaut, l'événement est écrit directement dans le module Analytics monté dans l'API.
# Si ANALYTICS_URL est défini, il est envoyé en HTTP à un service Analytics externe.
ANALYTICS_URL = os.getenv("ANALYTICS_URL", "")
ANALYTICS_ENABLED = os.getenv("ANALYTICS_ENABLED", "1") != "0"


def send_event(request_id: str, session_id: str, event_type: str, **fields) -> None:
    """Envoie un événement au service Analytics. Ne bloque jamais l'agent : en cas d'échec, on journalise."""
    if not ANALYTICS_ENABLED:
        return
    event = {"session_id": session_id, "event_type": event_type,
             "timestamp": datetime.now(timezone.utc).isoformat(), **fields}
    try:
        if ANALYTICS_URL:
            response = httpx.post(ANALYTICS_URL, json=event, timeout=2.0, trust_env=False)
            if response.status_code >= 300:
                log(request_id, "analytics_error", event_type=event_type, status=response.status_code)
        else:
            import analytics_mount
            analytics_mount.insert_event(event)
    except Exception as exc:  # l'analytics ne doit jamais faire échouer l'agent
        log(request_id, "analytics_error", event_type=event_type, error=type(exc).__name__)


def _send_results(request_id, session_id, event_type, items, **metadata) -> None:
    send_event(request_id, session_id, event_type, metadata={"source": "agent", **metadata})
    for item in items:
        send_event(request_id, session_id, "recommendation_impression", article_id=item["article_id"],
                   category_id=item["categorie"],
                   recommendation_id=f"{request_id}-{item['article_id']}",
                   metadata={"source": "agent", "content_mode": "real"})


# --- Outils -------------------------------------------------------------------
def _tool_recommend(request_id, interests, categories, top_k) -> list[dict]:
    started = time.time()
    try:
        rows = ml_service.recommend_articles(interests, categories, top_k)
    except ValueError:
        rows = []
    rows = [r for r in rows if r["similarity"] >= MIN_SIMILARITY]
    log(request_id, "tool", tool="recommend_articles",
        args={"interests": interests, "categories": categories, "top_k": top_k},
        results=[r["id"] for r in rows], duration_s=round(time.time() - started, 3))
    return rows


def _tool_classify(request_id, text) -> str | None:
    started = time.time()
    try:
        category = ml_service.classify_article(text)
    except ValueError:
        category = None
    log(request_id, "tool", tool="classify_article", args={"text": text[:300]},
        results=category, duration_s=round(time.time() - started, 3))
    return category


# --- Planification --------------------------------------------------------------
def _valid_call(call: dict) -> dict | None:
    """Valide les arguments proposés par le modèle."""
    function = call.get("function", {})
    args = function.get("arguments")
    if not isinstance(args, dict):
        return None
    if function.get("name") == "recommend_articles":
        interests = args.get("interests")
        if not isinstance(interests, list):
            return None
        interests = [i.strip() for i in interests if isinstance(i, str) and 0 < len(i.strip()) <= 60][:5]
        categories = [c for c in args.get("categories") or [] if c in CATEGORIES]
        return {"tool": "recommend_articles", "interests": interests, "categories": categories} if interests else None
    if function.get("name") == "classify_article":
        text = args.get("text")
        if isinstance(text, str) and text.strip():
            return {"tool": "classify_article", "text": text[:5000]}
    return None


def _plan(question: str) -> tuple[dict | None, str]:
    wants_classification = any(w in _norm(question) for w in CLASSIFY_INTENT)
    message = _chat([{"role": "system", "content": SYSTEM}, {"role": "user", "content": question}], tools=TOOLS)
    expected = "classify_article" if wants_classification else "recommend_articles"
    for call in (message or {}).get("tool_calls") or []:
        valid = _valid_call(call)
        if valid and valid["tool"] == expected:
            if valid["tool"] == "recommend_articles":
                # Garde-fou : le modèle met parfois un nom de catégorie à la place du sujet
                # (ex. « World », « Science/Tech ») ; on rejette alors son plan.
                if all(_norm(i) in GENERIC for i in valid["interests"]):
                    break
                # Les catégories viennent des règles du code, pas du modèle.
                valid["categories"] = rule_categories(question)
            return valid, "llm"

    # Plan de secours par règles
    if wants_classification:
        text = question.split(":", 1)[1].strip() if ":" in question else question
        return {"tool": "classify_article", "text": text}, "rules"
    words = [w for w in re.findall(r"[^\W_]+", question.lower()) if _norm(w) not in FILLER]
    categories = rule_categories(question)
    if not words and not categories:
        return None, "rules"
    topic = _translate(" ".join(words)) if words else " ".join(categories)
    return {"tool": "recommend_articles", "interests": [topic], "categories": categories}, "rules"


# --- Résumés et vérification ------------------------------------------------------
def _extractive(description: str) -> str:
    return re.split(r"(?<=[.!?])\s+", description.strip())[0][:300]


def _faithful(summary: str, source: str) -> bool:
    """Rejette un résumé vide, trop long, avec un nombre absent de la source ou trop de mots ajoutés."""
    numbers = lambda t: set(re.findall(r"\d+(?:[.,]\d+)?", t))
    return (0 < len(summary) <= max(400, len(source)) and numbers(summary) <= numbers(source)
            and grounding(summary, source) >= MIN_GROUNDING)


# Variantes de prompt de résumé (INE-42). « concis » est celle utilisée par défaut.
PROMPTS = {
    "concis": "Summarize the news in ONE short sentence in {language}. Use only facts from the text. Do not add anything.",
    "strict": "Rewrite the news in ONE sentence in {language}, reusing the words of the text. "
              "Never add a name, a number or a place that is not in the text.",
    "libre": "Write a short summary of this news in {language}. Explain why it matters.",
}
_WORD = re.compile(r"[a-zà-ÿ0-9]+")
_SHORT = {"the", "a", "an", "of", "in", "on", "to", "and", "is", "are", "was", "for", "with", "by", "at", "as", "it", "its"}


def grounding(summary: str, source: str) -> float:
    """Part des mots du résumé présents dans la source (1.0 = rien d'ajouté). Mesure de fidélité approchée."""
    words = [w for w in _WORD.findall(summary.lower()) if w not in _SHORT and len(w) > 2]
    if not words:
        return 0.0
    source_words = set(_WORD.findall(source.lower()))
    return sum(w in source_words for w in words) / len(words)


def summarize(request_id: str, article: dict, langue: str, temperature: float,
              prompt: str = "concis") -> tuple[str, str]:
    source = f"{article['title']}. {article['description']}"
    language = "French" if langue == "fr" else "English"
    message = _chat([
        {"role": "system", "content": PROMPTS[prompt].format(language=language)},
        {"role": "user", "content": source},
    ], temperature=temperature, num_predict=90)
    summary = (message or {}).get("content", "").strip()
    method = "llm"
    if message is None or not _faithful(summary, source):
        summary, method = _extractive(article["description"]), "extractif"
    log(request_id, "summary", article_id=article["id"], method=method)
    return summary, method


def _items(request_id, articles, langue, temperature, use_llm=True) -> list[dict]:
    items = []
    for article in articles:
        if use_llm:
            summary, method = summarize(request_id, article, langue, temperature)
        else:
            summary, method = _extractive(article["description"]), "extractif"
        # L'ID et le titre viennent toujours du catalogue, jamais du modèle.
        items.append({"article_id": article["id"], "titre": article["title"], "resume": summary,
                      "categorie": article["category"], "methode_resume": method})
    return items


def _sections(items: list[dict]) -> list[dict]:
    """Regroupe la revue par thème : texte = résumés mis bout à bout, source_ids = IDs du catalogue."""
    sections = []
    for category in CATEGORIES:
        group = [i for i in items if i["categorie"] == category]
        if group:
            sections.append({"theme": category, "texte": " ".join(i["resume"] for i in group),
                             "source_ids": [i["article_id"] for i in group], "items": group})
    return sections


# --- Points d'entrée ------------------------------------------------------------
def answer(question: str, top_k: int = 3, langue: str = "en", temperature: float = 0.0,
           session_id: str = "agent") -> dict:
    request_id = uuid.uuid4().hex[:12]
    log(request_id, "request", question=question, model=OLLAMA_MODEL)
    result = {"request_id": request_id, "refuse": False, "planner": None, "message": "",
              "categorie": None, "items": []}

    if not in_scope(question):
        result.update(refuse=True, message="Je réponds uniquement aux demandes sur les actualités "
                                           "(recherche, résumé, revue de presse, classification).")
        log(request_id, "refusal", reason="hors périmètre")
        send_event(request_id, session_id, "search", metadata={"source": "agent", "refused": True})
        return result

    plan, result["planner"] = _plan(question)
    log(request_id, "plan", planner=result["planner"], plan=plan)
    if plan is None:
        result["message"] = "Précisez un sujet, par exemple : « actualités sur le football »."
        return result

    if plan["tool"] == "classify_article":
        result["categorie"] = _tool_classify(request_id, plan["text"])
        result["message"] = (f"Catégorie prédite : {result['categorie']}." if result["categorie"]
                             else "Impossible de classer ce texte (il doit être en anglais).")
        return result

    articles = _tool_recommend(request_id, plan["interests"], plan["categories"], top_k)
    if not articles:
        result["message"] = "Aucun article du corpus ne correspond à cette demande."
        send_event(request_id, session_id, "search", metadata={"source": "agent", "n_results": 0})
        return result
    result["items"] = _items(request_id, articles, langue, temperature)
    _send_results(request_id, session_id, "search", result["items"], planner=result["planner"],
                  n_results=len(result["items"]), tools=[plan["tool"]], model=OLLAMA_MODEL)
    result["message"] = f"{len(articles)} article(s) trouvé(s) dans le corpus AG News (données historiques)."
    return result


def press_review(categories: list[str], limit: int, use_llm: bool = True, session_id: str = "agent") -> dict:
    """Revue de presse au format du frontend (PressReview) : quelques articles par catégorie, répartis à parts égales."""
    request_id = uuid.uuid4().hex[:12]
    log(request_id, "request", press_review=categories, limit=limit, model=OLLAMA_MODEL)
    base, extra = divmod(limit, len(categories))
    sections, all_items = [], []
    for position, category in enumerate(categories):
        n = base + (1 if position < extra else 0)
        if n == 0:
            continue
        rows = _tool_recommend(request_id, [category], [category], n)
        items = _items(request_id, rows, "en", 0.0, use_llm)
        all_items += items
        if items:
            sections.append({"category": category, "articles": [
                {"id": i["article_id"], "title": i["titre"], "summary": i["resume"], "category": category,
                 "source": "AG News"} for i in items]})
    _send_results(request_id, session_id, "digest_generated", all_items, n_results=len(all_items),
                  tools=["recommend_articles"], origin="press-review")
    return {"request_id": request_id, "generatedAt": datetime.now(timezone.utc).isoformat(), "sections": sections}


def feedback(request_id: str, session_id: str, rating: str, comment: str | None = None) -> dict:
    """Évaluation de l'utilisateur sur une réponse de l'agent : journal + événement Analytics `agent_feedback`."""
    log(request_id, "user_feedback", rating=rating, comment=comment)
    metadata = {"source": "agent", "rating": rating, "request_id": request_id}
    if comment:
        metadata["comment"] = comment
    send_event(request_id, session_id, "agent_feedback", metadata=metadata)
    return {"request_id": request_id, "rating": rating, "recorded": True}


def digest(profil: str, interests: list[str], categories: list[str] | None, top_k: int,
           langue: str = "en", temperature: float = 0.0, session_id: str = "agent") -> dict:
    request_id = uuid.uuid4().hex[:12]
    log(request_id, "request", digest=profil, model=OLLAMA_MODEL)
    articles = _tool_recommend(request_id, interests, categories or [], top_k)
    items = _items(request_id, articles, langue, temperature)
    _send_results(request_id, session_id, "digest_generated", items, n_results=len(items),
                  tools=["recommend_articles"])
    return {"profil": profil, "genere_le": datetime.now(timezone.utc).isoformat(), "items": items,
            "sections": _sections(items)}
