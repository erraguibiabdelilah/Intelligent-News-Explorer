"""Contrats d'interface du projet Intelligent News Explorer (INE-62).

Ces modèles sont le contrat entre M1 (ML), M2 (API / agent) et M3 (portail).
À valider par les trois membres avant toute modification.
"""
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

# Les 4 catégories d'AG News
Categorie = Literal["World", "Sports", "Business", "Sci/Tech"]
# Représentation utilisée pour la similarité
Methode = Literal["tfidf", "word2vec"]


class Article(BaseModel):
    id: str = Field(..., examples=["ag_7e3907ba2ac5786c2d1851db"], description="Identifiant stable (jamais réutilisé)")
    title: str
    description: str
    category: Categorie


class ArticlePage(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[Article]


class ClassifyRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000, examples=["Real Madrid wins the Champions League final"])


class Classification(BaseModel):
    """Sortie de classify_article(text)."""
    category: Categorie


class Profil(BaseModel):
    """Profil d'intérêts d'un lecteur."""
    nom: str = "anonyme"
    interets: list[str] = Field(default_factory=list, examples=[["football", "economy"]])
    categories: list[Categorie] = Field(default_factory=list)


class RecommendationRequest(BaseModel):
    """Contrat du moteur ML (M1), déjà utilisé par le portail."""
    interests: list[str] = Field(..., min_length=1, max_length=20, examples=[["football"]])
    categories_filter: Optional[list[Categorie]] = None
    top_k: int = Field(5, ge=1, le=50)
    method: Methode = "tfidf"


class Recommandation(Article):
    """Un article recommandé, avec sa similarité cosinus (pas une probabilité)."""
    similarity: float


class ReviewItem(BaseModel):
    article_id: str
    titre: str
    resume: str
    categorie: Categorie
    methode_resume: Literal["llm", "extractif"]


class Section(BaseModel):
    theme: Categorie
    texte: str
    source_ids: list[str]
    items: list[ReviewItem]


class Revue(BaseModel):
    """Revue de presse générée par l'agent. Chaque point garde l'ID de son article source."""
    profil: str
    genere_le: datetime
    items: list[ReviewItem]
    sections: list[Section] = Field(default_factory=list)


class AgentRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=500, examples=["Donne-moi les actualités sur le football"])
    top_k: int = Field(3, ge=1, le=10)
    langue: Literal["en", "fr"] = "en"
    temperature: float = Field(0.0, ge=0, le=1)
    session_id: str = Field("agent", min_length=1, max_length=128)


class AgentResponse(BaseModel):
    request_id: str
    refuse: bool
    planner: Optional[Literal["llm", "rules"]] = None
    message: str
    categorie: Optional[Categorie] = None
    items: list[ReviewItem] = Field(default_factory=list)


class FeedbackRequest(BaseModel):
    """Évaluation par l'utilisateur d'une réponse de l'agent (alimente Web Analytics)."""
    request_id: str = Field(..., min_length=1, max_length=64, examples=["a1b2c3d4e5f6"])
    rating: Literal["useful", "not_useful"]
    comment: Optional[str] = Field(None, max_length=500)
    session_id: str = Field("agent", min_length=1, max_length=128)


class FeedbackResponse(BaseModel):
    request_id: str
    rating: Literal["useful", "not_useful"]
    recorded: bool


class DigestRequest(BaseModel):
    profil: str = Field("anonyme", max_length=50)
    interests: list[str] = Field(..., min_length=1, max_length=20, examples=[["football", "olympics"]])
    categories_filter: Optional[list[Categorie]] = None
    top_k: int = Field(5, ge=1, le=10)
    langue: Literal["en", "fr"] = "en"
    temperature: float = Field(0.0, ge=0, le=1)
    session_id: str = Field("agent", min_length=1, max_length=128)


class PressReviewRequest(BaseModel):
    """Critères de la page « Revue de presse » du frontend (les dates sont ignorées : AG News n'a pas de dates)."""
    categories: list[Categorie] = Field(..., min_length=1, max_length=4)
    articleLimit: int = Field(6, ge=1, le=20)
    dateFrom: Optional[str] = None
    dateTo: Optional[str] = None
    session_id: str = Field("press-review", min_length=1, max_length=128)
    resume_llm: bool = True


class PressReviewArticle(BaseModel):
    id: str
    title: str
    summary: str
    category: Categorie
    source: str


class PressReviewSection(BaseModel):
    category: Categorie
    articles: list[PressReviewArticle]


class PressReviewResponse(BaseModel):
    request_id: Optional[str] = None
    generatedAt: datetime
    criteria: PressReviewRequest
    sections: list[PressReviewSection]
