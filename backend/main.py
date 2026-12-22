from contextlib import asynccontextmanager
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

import agent
import analytics_mount
import ml_service
from profiles import PROFILS
from schemas import (
    AgentRequest,
    AgentResponse,
    Article,
    ArticlePage,
    Categorie,
    Classification,
    ClassifyRequest,
    DigestRequest,
    FeedbackRequest,
    FeedbackResponse,
    PressReviewRequest,
    PressReviewResponse,
    Methode,
    Recommandation,
    RecommendationRequest,
    Revue,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    ml_service.load()
    analytics_mount.init()
    yield


app = FastAPI(
    title="Intelligent News Explorer API",
    description="API REST (FastAPI) : articles, classification, recommandations et agent de veille.",
    version="0.3.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173", "http://127.0.0.1:5173",
        "http://localhost:4173", "http://127.0.0.1:4173",
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


# INE-44 : module Analytics monté sous /analytics (événements, popularité, vue d'ensemble)
app.mount("/analytics", analytics_mount.create_mounted_app())


@app.get("/api/profiles", tags=["agent"])
def profiles() -> dict:
    return PROFILS


@app.get("/api/health", tags=["système"])
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/articles", response_model=ArticlePage, tags=["articles"])
def articles(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    category: Optional[Categorie] = None,
    q: Optional[str] = Query(None, max_length=200, description="Recherche dans le titre et la description"),
    mode: Literal["phrase", "all"] = Query("phrase", description="phrase : expression exacte ; all : tous les mots"),
) -> ArticlePage:
    total, items = ml_service.list_articles(page, page_size, category, q, mode)
    return ArticlePage(total=total, page=page, page_size=page_size, items=items)


@app.get("/api/articles/{article_id}", response_model=Article, tags=["articles"])
def article(article_id: str):
    found = ml_service.get_article(article_id)
    if found is None:
        raise HTTPException(status_code=404, detail="Article introuvable")
    return found


@app.get("/api/articles/{article_id}/similar", response_model=list[Recommandation], tags=["recommandation"])
def similar(article_id: str, top_k: int = Query(5, ge=1, le=50), method: Methode = "tfidf"):
    if ml_service.get_article(article_id) is None:
        raise HTTPException(status_code=404, detail="Article introuvable")
    return ml_service.similar_articles(article_id, top_k, method)


@app.post("/api/classify", response_model=Classification, tags=["classification"])
def classify(body: ClassifyRequest):
    try:
        return Classification(category=ml_service.classify_article(body.text))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/recommendations", response_model=list[Recommandation], tags=["recommandation"])
def recommendations(body: RecommendationRequest):
    try:
        return ml_service.recommend_articles(
            body.interests, body.categories_filter, body.top_k, body.method
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/agent", response_model=AgentResponse, tags=["agent"])
def ask_agent(body: AgentRequest):
    return agent.answer(body.question, body.top_k, body.langue, body.temperature, body.session_id)


@app.post("/api/digest", response_model=Revue, tags=["agent"])
def press_digest(body: DigestRequest):
    return agent.digest(body.profil, body.interests, body.categories_filter, body.top_k,
                        body.langue, body.temperature, body.session_id)


@app.post("/api/agent/feedback", response_model=FeedbackResponse, tags=["agent"])
def agent_feedback(body: FeedbackRequest):
    return agent.feedback(body.request_id, body.session_id, body.rating, body.comment)


@app.get("/api/agent/journal", tags=["agent"])
def journal(limit: int = Query(50, ge=1, le=500)) -> list[dict]:
    return agent.read_journal(limit)


@app.post("/api/press-review", response_model=PressReviewResponse, tags=["agent"])
def press_review(body: PressReviewRequest):
    review = agent.press_review(list(dict.fromkeys(body.categories)), body.articleLimit, body.resume_llm, body.session_id)
    return {**review, "criteria": body}
