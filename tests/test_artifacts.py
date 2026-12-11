"""Smoke tests verifying exported production artifacts and inference parity (Issue #7).

Runnable via either::

    pytest tests/test_artifacts.py
    python tests/test_artifacts.py
"""

from __future__ import annotations

import json
import math
import sys
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import shap
from sklearn.metrics import average_precision_score, f1_score, roc_auc_score

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.preprocessing import RAW_COLUMNS, TARGET_COLUMN, add_features, load_dataset, split_dataset

ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"
RAW_INPUT_COLUMNS = [c for c in RAW_COLUMNS if c != TARGET_COLUMN]
EXPECTED_FILES = (
    "classifier_pipeline.joblib",
    "kmeans_pipeline.joblib",
    "metrics.json",
    "eda_summary.json",
    "cluster_profiles.json",
    "feature_schema.json",
)
LGBM_FEATURE_WARN = "X does not have valid feature names"


def _load_raw_test_split() -> tuple[pd.DataFrame, pd.Series]:
    clean_df = load_dataset(drop_duplicates=True)
    _, X_test_feat, _, y_test = split_dataset(add_features(clean_df))
    return clean_df.loc[X_test_feat.index, RAW_INPUT_COLUMNS].copy(), y_test


def _assert_no_nan_or_inf(obj, path: str = "$") -> None:
    if isinstance(obj, float):
        assert math.isfinite(obj), f"Non-finite float at {path}: {obj}"
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _assert_no_nan_or_inf(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_no_nan_or_inf(item, f"{path}[{idx}]")


def test_artifact_files_exist_and_compact() -> None:
    for name in EXPECTED_FILES:
        p = ARTIFACTS_DIR / name
        assert p.exists() and p.stat().st_size > 0, f"Missing or empty artifact: {name}"
    total_mb = sum(p.stat().st_size for p in ARTIFACTS_DIR.iterdir() if p.is_file()) / (1024 * 1024)
    assert total_mb < 15.0, f"artifacts/ exceeded 15 MB budget: {total_mb:.2f} MB"


def test_classifier_inference_matches_notebook_metrics() -> None:
    bundle = joblib.load(ARTIFACTS_DIR / "classifier_pipeline.joblib")
    metrics = json.loads((ARTIFACTS_DIR / "metrics.json").read_text(encoding="utf-8"))
    X_test_raw, y_test = _load_raw_test_split()

    pipeline = bundle["pipeline"]
    threshold = float(bundle["threshold"])

    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
        proba = pipeline.predict_proba(X_test_raw)[:, 1]

    assert np.isfinite(proba).all()
    assert ((proba >= 0.0) & (proba <= 1.0)).all()

    ap = average_precision_score(y_test, proba)
    auc = roc_auc_score(y_test, proba)
    f1 = f1_score(y_test, proba >= threshold)

    expected = metrics["winner"]["heldout_at_oof_threshold"]
    assert abs(ap - expected["pr_auc"]) < 5e-4, f"AP drift: {ap} vs {expected['pr_auc']}"
    assert abs(auc - expected["roc_auc"]) < 5e-4, f"AUC drift: {auc} vs {expected['roc_auc']}"
    assert abs(f1 - expected["f1"]) < 5e-4, f"F1 drift: {f1} vs {expected['f1']}"
    assert abs(threshold - 0.29832925) < 1e-6


def test_five_row_inference_shap_and_unseen_category_safety() -> None:
    clf_bundle = joblib.load(ARTIFACTS_DIR / "classifier_pipeline.joblib")
    km_bundle = joblib.load(ARTIFACTS_DIR / "kmeans_pipeline.joblib")
    X_test_raw, _ = _load_raw_test_split()

    sample_5 = X_test_raw.iloc[:5].copy()
    pipeline = clf_bundle["pipeline"]

    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
        probs = pipeline.predict_proba(sample_5)[:, 1]
        # Verify single-row vs batch parity
        single_probs = np.array([pipeline.predict_proba(sample_5.iloc[[i]])[0, 1] for i in range(5)])
    np.testing.assert_allclose(probs, single_probs, atol=1e-12)

    # Verify SHAP additivity on the 5 sample rows
    fe_df = pipeline.named_steps["fe"].transform(sample_5)
    prep = pipeline.named_steps["prep"]
    model = pipeline.named_steps["model"]
    transformed = prep.transform(fe_df)
    explainer = shap.TreeExplainer(model, model_output="raw")
    shap_exp = explainer(transformed)
    vals = shap_exp.values[:, :, 1] if shap_exp.values.ndim == 3 else shap_exp.values
    margin = np.asarray(shap_exp.base_values) + vals.sum(axis=1)
    np.testing.assert_allclose(1.0 / (1.0 + np.exp(-margin)), probs, atol=1e-6)

    # Verify unseen categories do not crash OneHotEncoder(handle_unknown="ignore")
    unseen_row = sample_5.iloc[[0]].copy()
    unseen_row["Month"] = "Jan"
    unseen_row["TrafficType"] = 99
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
        unseen_prob = pipeline.predict_proba(unseen_row)[0, 1]
    assert 0.0 <= float(unseen_prob) <= 1.0

    # Verify K-Means inference on the same 5 raw rows
    km_feats = km_bundle["features"]
    clusters = km_bundle["pipeline"].predict(sample_5[km_feats])
    assert len(clusters) == 5
    for cid in clusters:
        assert int(cid) in km_bundle["persona_names"]


def test_kmeans_test_profile_parity_and_json_integrity() -> None:
    km_bundle = joblib.load(ARTIFACTS_DIR / "kmeans_pipeline.joblib")
    profiles = json.loads((ARTIFACTS_DIR / "cluster_profiles.json").read_text(encoding="utf-8"))
    X_test_raw, _ = _load_raw_test_split()

    labels = km_bundle["pipeline"].predict(X_test_raw[km_bundle["features"]])
    counts = pd.Series(labels).value_counts().to_dict()
    for row in profiles["test_clusters"]:
        assert counts.get(row["cluster_id"], 0) == row["sessions"]

    for json_name in ("metrics.json", "eda_summary.json", "cluster_profiles.json", "feature_schema.json"):
        data = json.loads((ARTIFACTS_DIR / json_name).read_text(encoding="utf-8"))
        _assert_no_nan_or_inf(data, json_name)

    metrics = json.loads((ARTIFACTS_DIR / "metrics.json").read_text(encoding="utf-8"))
    env = metrics.get("environment", {})
    for key in ("python_version", "sklearn_version", "lightgbm_version", "generated_by"):
        assert key in env and env[key], f"Missing environment.{key} in metrics.json"


if __name__ == "__main__":
    test_artifact_files_exist_and_compact()
    test_classifier_inference_matches_notebook_metrics()
    test_five_row_inference_shap_and_unseen_category_safety()
    test_kmeans_test_profile_parity_and_json_integrity()
    print("ALL INFERENCE CONTRACT SMOKE TESTS PASSED.")
