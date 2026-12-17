"""Validation des modèles sauvegardés sur le split test officiel AG News.

Exécution locale depuis la racine du backend : python ml/validate_ag_news.py
Charge uniquement les artefacts produits par l'équipe. Aucun réentraînement.
"""
from pathlib import Path
import numpy as np
import pandas as pd
import joblib
from scipy.sparse import load_npz
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix

CATEGORIES = {1: "World", 2: "Sports", 3: "Business", 4: "Sci/Tech"}

def evaluate_saved_models(root):
    root = Path(root)
    vectors = root / "data/vectors"
    results_dir = root / "results"
    results_dir.mkdir(parents=True, exist_ok=True)
    test = pd.read_parquet(root / "data/processed/test_processed.parquet")
    catalog = pd.read_parquet(root / "data/processed/articles.parquet")
    y = np.load(vectors / "y_test.npy", allow_pickle=False)
    test_ids = np.load(vectors / "test_ids.npy", allow_pickle=False)
    train_ids = np.load(vectors / "train_ids.npy", allow_pickle=False)
    if len(test) != 7600 or len(y) != 7600:
        raise ValueError("Le split test AG News doit contenir exactement 7600 articles.")
    if set(np.unique(y)) != set(CATEGORIES):
        raise ValueError("Les quatre catégories sont requises.")
    if not np.array_equal(y, test["label"].to_numpy()) or not np.array_equal(test_ids, test["id"].to_numpy(dtype=str)):
        raise ValueError("Labels / identifiants de test désalignés.")
    if set(train_ids).intersection(test_ids):
        raise ValueError("Un texte du catalogue d'entraînement est aussi dans le test.")
    if not np.array_equal(train_ids, catalog["id"].to_numpy(dtype=str)):
        raise ValueError("Catalogue et identifiants train désalignés.")
    if not catalog["id"].is_unique:
        raise ValueError("Identifiants train dupliqués.")
    rows = []
    predictions = pd.DataFrame({"id": test_ids, "Actual": y})
    for name, suffix, matrix_name, sparse in [
        ("BoW + MultinomialNB", "bow", "X_test_bow.npz", True),
        ("TF-IDF + MultinomialNB", "tfidf", "X_test_tfidf.npz", True),
        ("Word2Vec + GaussianNB", "word2vec", "X_test_w2v.npy", False)
    ]:
        matrix = load_npz(vectors / matrix_name) if sparse else np.load(vectors / matrix_name, allow_pickle=False)
        model = joblib.load(root / "models" / f"naive_bayes_{suffix}.pkl")
        if matrix.shape != (len(y), model.n_features_in_):
            raise ValueError(f"Dimensions incompatibles : {name}")
        if not np.isfinite(matrix.data if sparse else matrix).all():
            raise ValueError(f"Valeurs non finies : {name}")
        if set(model.classes_) != set(CATEGORIES):
            raise ValueError(f"Classes apprises incorrectes : {name}")
        pred = model.predict(matrix)
        if len(pred) != len(y) or not set(pred).issubset(CATEGORIES):
            raise ValueError(f"Prédictions invalides : {name}")
        predictions[name] = pred
        rows.append({
            "Model": name, "Test samples": len(y),
            "Accuracy": accuracy_score(y, pred),
            "Precision (macro)": precision_score(y, pred, labels=list(CATEGORIES), average="macro", zero_division=0),
            "Recall (macro)": recall_score(y, pred, labels=list(CATEGORIES), average="macro", zero_division=0),
            "F1 (macro)": f1_score(y, pred, labels=list(CATEGORIES), average="macro", zero_division=0)
        })
        cm = confusion_matrix(y, pred, labels=list(CATEGORIES))
        pd.DataFrame(cm, index=list(CATEGORIES.values()), columns=list(CATEGORIES.values())).to_csv(
            results_dir / f"final_validation_confusion_{suffix}.csv")
    scores = pd.DataFrame(rows)
    scores.to_csv(results_dir / "final_validation_results.csv", index=False)
    predictions.to_csv(results_dir / "final_validation_predictions.csv", index=False)
    return scores, predictions

if __name__ == "__main__":
    scores, _ = evaluate_saved_models(Path(__file__).resolve().parent)
    print(scores.to_string(index=False))
