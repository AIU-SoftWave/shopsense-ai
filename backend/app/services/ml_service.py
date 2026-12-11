"""Model loading, inference, K-Means assignment and local SHAP (Issue #8).

Artifacts are resolved relative to this file (never absolute paths); override with
the ``ARTIFACTS_DIR`` env var (e.g. in Docker). The pickled classifier pipeline
references ``src.preprocessing`` so the repository root is put on ``sys.path``.
"""

from __future__ import annotations

import json
import os
import sys
import threading
import warnings
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import shap

PROJECT_ROOT = Path(__file__).resolve().parents[3]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

ARTIFACTS_DIR = Path(os.getenv("ARTIFACTS_DIR", PROJECT_ROOT / "artifacts")).resolve()

JSON_ARTIFACTS = ("eda_summary.json", "metrics.json", "feature_schema.json", "cluster_profiles.json")
MODEL_ARTIFACTS = ("classifier_pipeline.joblib", "kmeans_pipeline.joblib")
LGBM_FEATURE_WARN = "X does not have valid feature names"

TOP_K_SHAP = 5


class ArtifactsNotReady(RuntimeError):
    """Raised when required artifacts are missing or failed to load."""


def _feature_names(prep: Any) -> list[str]:
    names = prep.get_feature_names_out()
    return [str(n).split("__", 1)[-1] for n in names]


class MLService:
    def __init__(self, artifacts_dir: Path = ARTIFACTS_DIR) -> None:
        self.artifacts_dir = artifacts_dir
        self._lock = threading.Lock()
        self._json: dict[str, Any] = {}
        self._clf: Any = None
        self._km: Any = None
        self._explainer: Any = None
        self._feature_names: list[str] = []
        self.threshold: float = 0.5
        self.load_error: str | None = None

    # ---- readiness -------------------------------------------------------
    def missing_artifacts(self) -> list[str]:
        return [n for n in (*JSON_ARTIFACTS, *MODEL_ARTIFACTS) if not (self.artifacts_dir / n).is_file()]

    @property
    def json_loaded(self) -> bool:
        return all(n in self._json for n in JSON_ARTIFACTS)

    @property
    def models_loaded(self) -> bool:
        return self._clf is not None and self._km is not None

    def load(self) -> None:
        """Load everything; records ``load_error`` instead of raising."""
        with self._lock:
            try:
                missing = self.missing_artifacts()
                if missing:
                    raise FileNotFoundError(f"missing artifacts: {', '.join(missing)}")
                self._json = {
                    n: json.loads((self.artifacts_dir / n).read_text(encoding="utf-8")) for n in JSON_ARTIFACTS
                }
                clf_bundle = joblib.load(self.artifacts_dir / "classifier_pipeline.joblib")
                self._km = joblib.load(self.artifacts_dir / "kmeans_pipeline.joblib")
                self._clf = clf_bundle["pipeline"]
                self.threshold = float(clf_bundle["threshold"])
                model = self._clf.named_steps["model"]
                self._explainer = shap.TreeExplainer(model, model_output="raw")
                self._feature_names = _feature_names(self._clf.named_steps["prep"])
                self.load_error = None
            except Exception as exc:  # noqa: BLE001 - surfaced via /health, not a crash
                self._clf = self._km = self._explainer = None
                self.load_error = f"{type(exc).__name__}: {exc}"

    def _require_json(self, name: str) -> Any:
        if name not in self._json:
            raise ArtifactsNotReady(f"{name} is not loaded")
        return self._json[name]

    def _require_models(self) -> None:
        if not self.models_loaded:
            raise ArtifactsNotReady(self.load_error or "models are not loaded")

    # ---- analytics JSON --------------------------------------------------
    def overview(self) -> dict[str, Any]:
        return {
            "eda_summary": self._require_json("eda_summary.json"),
            "metrics": self._require_json("metrics.json"),
            "feature_schema": self._require_json("feature_schema.json"),
        }

    def segments(self) -> dict[str, Any]:
        return self._require_json("cluster_profiles.json")

    # ---- inference -------------------------------------------------------
    def risk_band(self, p: float) -> str:
        if p >= self.threshold:
            return "High"
        if p >= self.threshold / 2:
            return "Medium"
        return "Low"

    def _persona(self, cluster_id: int) -> str:
        return str(self._km["persona_names"].get(int(cluster_id), f"Cluster {int(cluster_id)}"))

    def _score(self, df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
            proba = self._clf.predict_proba(df)[:, 1]
            clusters = self._km["pipeline"].predict(df[self._km["features"]])
        return np.asarray(proba, dtype=float), np.asarray(clusters, dtype=int)

    def predict_one(self, row: dict[str, Any]) -> dict[str, Any]:
        self._require_models()
        df = pd.DataFrame([row])
        proba, clusters = self._score(df)
        p, cid = float(proba[0]), int(clusters[0])

        fe_df = self._clf.named_steps["fe"].transform(df)
        transformed = self._clf.named_steps["prep"].transform(fe_df)
        exp = self._explainer(transformed)
        vals = exp.values[:, :, 1] if exp.values.ndim == 3 else exp.values
        vals = np.asarray(vals[0], dtype=float)
        order = np.argsort(-np.abs(vals))[:TOP_K_SHAP]
        drivers = [
            {
                "feature": self._feature_names[i],
                "shap_value": round(float(vals[i]), 6),
                "direction": "increases_purchase" if vals[i] >= 0 else "decreases_purchase",
            }
            for i in order
        ]
        return {
            "purchase_probability": round(p, 6),
            "predicted_revenue": p >= self.threshold,
            "threshold": round(self.threshold, 6),
            "risk_band": self.risk_band(p),
            "cluster_id": cid,
            "persona_name": self._persona(cid),
            "top_shap_drivers": drivers,
        }

    def predict_many(self, df: pd.DataFrame) -> list[dict[str, Any]]:
        self._require_models()
        proba, clusters = self._score(df)
        return [
            {
                "purchase_probability": round(float(p), 6),
                "predicted_revenue": bool(p >= self.threshold),
                "risk_band": self.risk_band(float(p)),
                "cluster_id": int(c),
                "persona_name": self._persona(int(c)),
            }
            for p, c in zip(proba, clusters, strict=True)
        ]


service = MLService()
