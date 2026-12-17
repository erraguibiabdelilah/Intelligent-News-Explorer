"""Exemple local : à adapter au backend principal d'Alaoui."""
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
import json
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from . import ml_engine

@asynccontextmanager
async def lifespan(app: FastAPI):
    ml_engine.initialize(Path(__file__).resolve().parent)
    yield

app = FastAPI(title="Intelligent News Explorer — ML", lifespan=lifespan)
Category = Literal["World", "Sports", "Business", "Sci/Tech"]
Method = Literal["tfidf", "word2vec"]

class ClassificationInput(BaseModel):
    text: str = Field(min_length=1, max_length=5000)

class RecommendationInput(BaseModel):
    interests: list[str] = Field(min_length=1, max_length=20)
    categories_filter: list[Category] | None = None
    top_k: int = Field(default=5, ge=1, le=50)
    method: Method = "tfidf"

def as_records(frame):
    return json.loads(frame.to_json(orient="records", force_ascii=False))

@app.post("/api/classify")
def classify(body: ClassificationInput):
    try:
        return {"category": ml_engine.classify_article(body.text)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@app.post("/api/recommendations")
def recommend(body: RecommendationInput):
    try:
        return as_records(ml_engine.recommend_articles(
            body.interests, body.categories_filter, body.top_k, body.method
        ))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@app.get("/api/articles/{article_id}/similar")
def similar(article_id: str, top_k: int = Query(5, ge=1, le=50), method: Method = "tfidf"):
    try:
        return as_records(ml_engine.get_similar_articles(article_id, top_k, method))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
