# Intelligent News Explorer — moteur ML pour le backend

**Groupe 3 — Erraguibi → Alaoui.** Ce paquet contient les artefacts de la partie
Machine Learning, déjà entraînés dans Colab. Il ne contient ni le portail React,
ni l'agent Ollama, ni l'ensemble du backend FastAPI. L'exemple d'API est facultatif.

## 1. Décompresser

Décompresser l'archive à la racine du projet backend (elle contient un dossier
`ml/`). Conserver toute l'arborescence. Ne pas renommer ou réordonner le catalogue.

    ml/
      ml_engine.py
      ml_manifest.json
      requirements_ml.txt
      requirements_backend.txt
      README_INTEGRATION.md
      test_ml_engine.py
      api_example.py
      checksums.sha256
      models/
        tfidf_vectorizer.pkl
        naive_bayes_tfidf.pkl
        word2vec.model (+ éventuels fichiers annexes)
      data/
        processed/articles.parquet
        vectors/X_train_tfidf.npz
        vectors/X_train_w2v.npy
        vectors/train_ids.npy

Le modèle Naïve Bayes et le vectoriseur TF-IDF servent à la classification.
Le TF-IDF et Word2Vec servent à la similarité et à la recommandation.
Le catalogue contient les articles AG News originaux, les catégories et leurs
identifiants stables. Les lignes de ses vecteurs doivent rester alignées sur lui.
Ces fichiers sont nécessaires ensemble : un fichier .pkl seul est insuffisant.
Le paquet inclut également les classifieurs BoW/Word2Vec, le vectoriseur BoW,
le split test prétraité, les matrices de test et les résultats scientifiques.
Les matrices d’entraînement BoW et les données d’entraînement prétraitées
complètes restent dans Colab/Drive ; le Notebook permet de les recréer.

## 2. Installer les dépendances (Linux/macOS)

Utiliser une version de Python compatible avec celle ayant créé les artefacts
(voir export_metadata.json et ml_manifest.json). Garder les versions pinnées
des bibliothèques ML pour éviter des incompatibilités de sérialisation.

Depuis la racine du projet qui contient ml/ :

    python3 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r ml/requirements_backend.txt
    python -m nltk.downloader stopwords wordnet omw-1.4 averaged_perceptron_tagger_eng

Sous Windows PowerShell, remplacer la commande d'activation par :
`.\.venv\Scripts\Activate.ps1` et utiliser `py -m venv .venv` si nécessaire.

Les ressources NLTK sont à installer une fois. Si le backend s'exécute dans
Docker ou sous un autre compte, les installer dans cet environnement.
Si pip ne trouve pas de versions compatibles, utiliser la version de Python
de l'entraînement ; ne pas modifier arbitrairement les versions ML.

## 3. Vérifier le moteur local

    python ml/test_ml_engine.py

Le test vérifie le chargement, un exemple de classification et les formats de
recommandations. Il n'impose pas une catégorie particulière à une prédiction :
les performances scientifiques doivent être mesurées dans le Notebook.

## Validation scientifique en local (test AG News)

    python ml/validate_ag_news.py

Ce script recharge les artefacts et calcule les scores des trois classifieurs
sur les 7 600 articles du split test, sans réentraînement. Les résultats
et matrices de confusion sont dans `ml/results/`. Consulter notamment
`validation_status.json`, `final_validation_results.csv`,
`backend_functional_tests.csv` et les fichiers de recommandations.
La précision humaine des recommandations reste non calculée si la grille
n'a pas été complétée. Le nombre de jugements est indiqué dans le statut.
Les fichiers facultatifs KNN, K-means et CAH contiennent des résultats sur
des échantillons et ne sont pas des modèles de déploiement.

## 4. Intégrer le moteur dans le backend

Dans un fichier Python situé à la racine du projet (à côté de ml/) :

```python
from pathlib import Path
import json
from ml import ml_engine

ML_ROOT = Path(__file__).resolve().parent / "ml"
# Initialiser une seule fois au démarrage, pas à chaque requête.
ml_engine.initialize(ML_ROOT)

category = ml_engine.classify_article("The football team won the championship.")
articles = ml_engine.recommend_articles(
    interests=["football", "artificial intelligence"],
    categories_filter=["Sports", "Sci/Tech"],
    top_k=5,
    method="tfidf",
)
data = json.loads(articles.to_json(orient="records", force_ascii=False))
if data:
    similar = ml_engine.get_similar_articles(data[0]["id"], top_k=5)
    similar_json = json.loads(similar.to_json(orient="records", force_ascii=False))
```

L'API de l'application peut appeler ces fonctions depuis ses services. Si le
fichier appelant est dans un sous-dossier, calculer ML_ROOT par rapport à la
racine réelle, ou utiliser une variable d'environnement avec le chemin absolu.

## 5. Contrat des fonctions

| Fonction | Entrée | Sortie |
|---|---|---|
| initialize(root) | Chemin du dossier ml/ | Charge catalogue, modèles et vecteurs en mémoire |
| classify_article(text) | Texte en anglais | Nom d'une catégorie (str) |
| recommend_articles(interests, categories_filter=None, top_k=5, method="tfidf") | Chaîne ou liste d'intérêts anglais ; filtre de catégories facultatif ; k positif ; méthode tfidf ou word2vec | DataFrame trié par similarité décroissante |
| get_similar_articles(article_id, top_k=5, method="tfidf") | Identifiant textuel d'un article du catalogue | DataFrame d'articles similaires, excluant l'article lui-même |

Les quatre catégories acceptées : World, Sports, Business, Sci/Tech.
Les colonnes des DataFrames : id (str), title, description, category, similarity.
Les scores cosinus ne sont pas des probabilités. Les résultats peuvent être
vides (par exemple requête hors vocabulaire) ou contenir moins de k articles.
Les ids ne sont pas des indices numériques. Gérer ValueError (texte vide,
aucun mot connu lors d'une classification, catégorie/méthode/id invalide).
L'agent doit transmettre des intérêts en anglais et utiliser les titres /
descriptions récupérés ; AG News est un corpus historique, pas un flux en direct.

## 6. Essayer une API FastAPI locale (facultatif)

    python -m pip install fastapi uvicorn
    python -m uvicorn ml.api_example:app --host 127.0.0.1 --port 8000

Ouvrir http://127.0.0.1:8000/docs pour essayer les trois routes. Le fichier
api_example.py illustre le contrat, il ne remplace pas le backend d'Alaoui.
Cette démonstration est locale, sans authentification ni limites de débit de
production. Ne pas l'exposer publiquement telle quelle.

## 7. Diagnostic rapide

- FileNotFoundError : vérifier l'arborescence et ML_ROOT ; décompresser toute l'archive.
- LookupError NLTK : relancer la commande de téléchargement des ressources.
- Incompatibilité Joblib/Gensim : utiliser les versions et Python documentés.
- Catalogue désaligné : reprendre l'archive complète, ne pas mélanger les exports.
- Résultat vide : utiliser des termes anglais présents dans AG News.
- Temps de démarrage : le chargement des matrices et des vecteurs est effectué
  une seule fois. Tenir compte de la RAM ; plusieurs workers peuvent dupliquer
  ces données en mémoire.

Charger exclusivement les modèles Joblib/Gensim produits par l'équipe et
provenant d'une source de confiance. Ne pas déposer les gros fichiers dans Git :
conserver l'archive séparément ou utiliser Git LFS si l'équipe en a besoin.
