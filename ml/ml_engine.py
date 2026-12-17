"""Moteur NLP, classification et recommandation d'Intelligent News Explorer."""

import html
import re
from functools import lru_cache
from pathlib import Path

import joblib
import nltk
import numpy as np
import pandas as pd
from gensim.models import Word2Vec
from nltk.corpus import stopwords, wordnet
from nltk.stem import WordNetLemmatizer
from nltk.tokenize import RegexpTokenizer
from scipy.sparse import load_npz
from sklearn.metrics.pairwise import cosine_similarity


# Configuration

categories = {
    1: "World",
    2: "Sports",
    3: "Business",
    4: "Sci/Tech",
}

tokenizer = RegexpTokenizer(r"\w+")
lemmatizer = WordNetLemmatizer()
stop_words = set(stopwords.words("english")) - {"no", "not", "nor"}

_initialized = False


# Chargement des artefacts

def initialize(root):
    """Charge les artefacts ML une fois, au démarrage du backend."""
    global catalog, id_to_pos
    global X_train_tfidf, X_train_w2v
    global tfidf_vectorizer, word2vec_model, model_tfidf
    global _initialized

    _initialized = False
    root = Path(root)
    models_dir = root / "models"
    vectors_dir = root / "data" / "vectors"
    processed_dir = root / "data" / "processed"

    catalog = pd.read_parquet(
        processed_dir / "articles.parquet"
    ).reset_index(drop=True)

    X_train_tfidf = load_npz(vectors_dir / "X_train_tfidf.npz")
    X_train_w2v = np.load(
        vectors_dir / "X_train_w2v.npy",
        allow_pickle=False,
    )
    train_ids = np.load(
        vectors_dir / "train_ids.npy",
        allow_pickle=False,
    )

    # Seuls les artefacts de confiance doivent être chargés.
    tfidf_vectorizer = joblib.load(models_dir / "tfidf_vectorizer.pkl")
    model_tfidf = joblib.load(models_dir / "naive_bayes_tfidf.pkl")
    word2vec_model = Word2Vec.load(str(models_dir / "word2vec.model"))

    _validate_artifacts(train_ids)

    id_to_pos = {
        article_id: position
        for position, article_id in enumerate(catalog["id"])
    }
    _initialized = True


def _validate_artifacts(train_ids):
    """Vérifie la cohérence du catalogue, des vecteurs et des modèles."""
    if not catalog["id"].is_unique:
        raise ValueError("Identifiants d'articles dupliqués")

    if not np.array_equal(catalog["id"].to_numpy(dtype=str), train_ids):
        raise ValueError("Catalogue et vecteurs désalignés")

    if not len(catalog) == X_train_tfidf.shape[0] == X_train_w2v.shape[0]:
        raise ValueError("Dimensions du catalogue et des vecteurs incompatibles")

    feature_count = len(tfidf_vectorizer.get_feature_names_out())

    if X_train_tfidf.shape[1] != feature_count:
        raise ValueError("Dimension TF-IDF incompatible")

    if model_tfidf.n_features_in_ != feature_count:
        raise ValueError("Dimension du classifieur incompatible")

    if X_train_w2v.shape[1] != word2vec_model.vector_size:
        raise ValueError("Dimension Word2Vec incompatible")

    if set(model_tfidf.classes_) != set(categories):
        raise ValueError("Classes du modèle incompatibles")


def _require_initialized():
    if not _initialized:
        raise RuntimeError("Appeler initialize(root) avant d'utiliser le moteur ML.")


# Prétraitement NLP

def clean_text(text):
    """Nettoie un texte en reproduisant le prétraitement d'entraînement."""
    text = html.unescape(text).lower()
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def tokenize_text(text):
    return tokenizer.tokenize(text)


def remove_stopwords(tokens):
    return [word for word in tokens if word not in stop_words]


def get_wordnet_pos(tag):
    """Convertit une étiquette grammaticale NLTK en catégorie WordNet."""
    if tag.startswith("J"):
        return wordnet.ADJ
    if tag.startswith("V"):
        return wordnet.VERB
    if tag.startswith("R"):
        return wordnet.ADV
    return wordnet.NOUN


@lru_cache(maxsize=100_000)
def lemmatize_word(word, pos):
    return lemmatizer.lemmatize(word, pos)


def lemmatize_tokens(tokens):
    return [
        lemmatize_word(word, get_wordnet_pos(tag))
        for word, tag in nltk.pos_tag(tokens)
    ]


def preprocess_text(text):
    """Applique la chaîne NLP utilisée pendant l'entraînement."""
    tokens = tokenize_text(clean_text(text))
    tokens = remove_stopwords(tokens)
    tokens = lemmatize_tokens(tokens)
    return " ".join(tokens)


# Vectorisation

def document_vector(tokens):
    """Représente un document par la moyenne des vecteurs de ses mots."""
    _require_initialized()

    vectors = [
        word2vec_model.wv[word]
        for word in tokens
        if word in word2vec_model.wv
    ]

    if not vectors:
        return np.zeros(word2vec_model.vector_size, dtype=np.float32)

    return np.mean(vectors, axis=0)


def _select_matrix(method):
    """Sélectionne la représentation utilisée pour la similarité."""
    if method == "tfidf":
        return X_train_tfidf
    if method == "word2vec":
        return X_train_w2v
    raise ValueError("Méthode : tfidf ou word2vec")


# Classification supervisée

def classify_article(text):
    """Prédit la catégorie d'un article anglais avec Naïve Bayes."""
    _require_initialized()

    processed_text = preprocess_text(text)

    if not processed_text.strip():
        raise ValueError("Texte vide après prétraitement")

    vector = tfidf_vectorizer.transform([processed_text])

    if vector.nnz == 0:
        raise ValueError("Aucun mot connu du vectoriseur")

    prediction = model_tfidf.predict(vector)[0]
    return categories[int(prediction)]


# Similarité et recommandation

def rank_articles(
    query_vector,
    matrix,
    top_k=5,
    categories_filter=None,
    exclude_id=None,
):
    """Renvoie les articles les plus proches selon la similarité cosinus."""
    _require_initialized()

    if not isinstance(top_k, (int, np.integer)) or top_k <= 0:
        raise ValueError("top_k doit être un entier positif")

    candidates = catalog

    if categories_filter is not None:
        if isinstance(categories_filter, str):
            categories_filter = [categories_filter]

        unknown = set(categories_filter) - set(categories.values())
        if unknown:
            raise ValueError(f"Catégories inconnues : {unknown}")

        candidates = candidates[candidates["category"].isin(categories_filter)]

    if exclude_id is not None:
        candidates = candidates[candidates["id"] != exclude_id]

    positions = candidates.index.to_numpy(dtype=int)

    if len(positions) == 0:
        scores = np.array([], dtype=float)
    else:
        scores = cosine_similarity(
            query_vector,
            matrix[positions],
        ).ravel()

        # Écarter les scores nuls, négatifs ou non finis.
        valid = np.isfinite(scores) & (scores > 0)
        positions = positions[valid]
        scores = scores[valid]

        order = np.argsort(-scores, kind="stable")[:top_k]
        positions = positions[order]
        scores = scores[order]

    results = catalog.iloc[positions].copy()
    results["similarity"] = scores
    return results.reset_index(drop=True)


def get_similar_articles(article_id, top_k=5, method="tfidf"):
    """Retrouve des articles similaires, sans inclure l'article de départ."""
    _require_initialized()

    if article_id not in id_to_pos:
        raise ValueError("Article introuvable")

    matrix = _select_matrix(method)
    position = id_to_pos[article_id]
    query_vector = matrix[position:position + 1]

    return rank_articles(
        query_vector=query_vector,
        matrix=matrix,
        top_k=top_k,
        exclude_id=article_id,
    )


def recommend_articles(
    interests,
    categories_filter=None,
    top_k=5,
    method="tfidf",
):
    """Recommande des articles à partir d'un profil de centres d'intérêt."""
    _require_initialized()

    matrix = _select_matrix(method)
    query = interests if isinstance(interests, str) else " ".join(interests)
    processed_text = preprocess_text(query)

    if method == "tfidf":
        query_vector = tfidf_vectorizer.transform([processed_text])
    else:
        query_vector = document_vector(processed_text.split()).reshape(1, -1)

    return rank_articles(
        query_vector=query_vector,
        matrix=matrix,
        top_k=top_k,
        categories_filter=categories_filter,
    )
