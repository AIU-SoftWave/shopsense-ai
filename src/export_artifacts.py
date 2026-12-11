"""Export production ML artifacts and grounded JSON stats for ShopSense AI (Issue #7).

Produces six lightweight, reproducible artifacts under ``artifacts/``:
1. ``classifier_pipeline.joblib`` — End-to-end raw-input pipeline
   (``add_features`` -> ``ColumnTransformer`` -> tuned ``LGBMClassifier``) + OOF threshold.
2. ``kmeans_pipeline.joblib`` — Behavioral ``log1p`` -> ``StandardScaler`` -> ``KMeans(k=3)``
   pipeline + ordered feature list + persona name map.
3. ``metrics.json`` — Verified model comparison, held-out metrics, confusion matrix,
   ``PageValues`` ablation results, and top global SHAP drivers.
4. ``eda_summary.json`` — Ground-truth EDA aggregations (raw & deduplicated) for the
   Dashboard (#11) and Grounded AI Assistant (#10).
5. ``cluster_profiles.json`` — Per-cluster metrics, standardized centers, Elbow/Silhouette
   selection curve, and stratified 2D PCA coordinates for visualization.
6. ``feature_schema.json`` — Allowed categories, numerical ranges/defaults, and
   realistic preset sessions for input validation and What-If sliders (#9).
"""

from __future__ import annotations

import json
import platform
import warnings
from pathlib import Path
from typing import Any

import joblib
import lightgbm
import numpy as np
import pandas as pd
import shap
import sklearn
import xgboost
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline
from lightgbm import LGBMClassifier
from sklearn.base import clone
from sklearn.cluster import KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    silhouette_score,
)
from sklearn.model_selection import (
    RandomizedSearchCV,
    StratifiedKFold,
    cross_val_predict,
    cross_validate,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, RobustScaler, StandardScaler
from threadpoolctl import threadpool_limits
from xgboost import XGBClassifier

from src.preprocessing import (
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    PROJECT_ROOT,
    RANDOM_STATE,
    RAW_COLUMNS,
    RAW_NUMERIC_FEATURES,
    TARGET_COLUMN,
    add_features,
    build_preprocessor,
    get_feature_names,
    load_dataset,
    split_dataset,
)

ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"
MONTH_ORDER = ("Feb", "Mar", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
BEHAVIORAL_FEATURES = (
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "PageValues",
)
RAW_INPUT_COLUMNS = tuple(c for c in RAW_COLUMNS if c != TARGET_COLUMN)
LGBM_FEATURE_WARN = "X does not have valid feature names"


class BalancedXGBClassifier(XGBClassifier):
    """Set positive-to-negative class weight from each fit's training labels."""

    def fit(self, X, y, **kwargs):
        positives = np.count_nonzero(np.asarray(y) == 1)
        self.set_params(scale_pos_weight=(len(y) - positives) / positives)
        return super().fit(X, y, **kwargs)


def _select_oof_threshold(y_true: pd.Series, oof_scores: np.ndarray) -> float:
    precision, recall, thresholds = precision_recall_curve(y_true, oof_scores)
    denom = precision[:-1] + recall[:-1]
    f1 = np.divide(
        2 * precision[:-1] * recall[:-1],
        denom,
        out=np.zeros_like(denom),
        where=denom != 0,
    )
    return float(thresholds[int(np.argmax(f1))])


def _eval_binary(y_true: pd.Series, proba: np.ndarray, threshold: float) -> dict[str, float]:
    preds = proba >= threshold
    return {
        "threshold": round(float(threshold), 6),
        "pr_auc": round(float(average_precision_score(y_true, proba)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, proba)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "accuracy": round(float(accuracy_score(y_true, preds)), 4),
    }


def _train_and_verify_classifier(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> tuple[Pipeline, float, dict[str, Any], list[dict[str, Any]]]:
    """Reproduce Issue #4 winner, comparison table, PageValues ablation, and SHAP summary."""
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)
    base_models = {
        "Logistic Regression": LogisticRegression(max_iter=4000, random_state=RANDOM_STATE),
        "Random Forest": RandomForestClassifier(n_estimators=120, n_jobs=1, random_state=RANDOM_STATE),
        "XGBoost": XGBClassifier(n_estimators=120, tree_method="hist", n_jobs=1, random_state=RANDOM_STATE),
        "LightGBM": LGBMClassifier(n_estimators=120, verbosity=-1, n_jobs=1, random_state=RANDOM_STATE),
    }

    def make_pipe(name: str, strategy: str) -> ImbPipeline:
        model = clone(base_models[name])
        sampler: Any = "passthrough"
        if strategy == "weighted":
            if name == "XGBoost":
                model = BalancedXGBClassifier(**model.get_params())
            else:
                model.set_params(class_weight="balanced")
        elif strategy == "SMOTE":
            sampler = SMOTE(random_state=RANDOM_STATE)
        return ImbPipeline([("prep", build_preprocessor()), ("resample", sampler), ("model", model)])

    cv_rows: list[dict[str, Any]] = []
    with warnings.catch_warnings(), threadpool_limits(limits=1):
        warnings.filterwarnings("ignore", message=LGBM_FEATURE_WARN)
        for name in base_models:
            for strategy in ("raw", "weighted", "SMOTE"):
                scores = cross_validate(
                    make_pipe(name, strategy),
                    X_train,
                    y_train,
                    cv=cv,
                    scoring={"ap": "average_precision", "roc_auc": "roc_auc", "f1": "f1"},
                    error_score="raise",
                )
                cv_rows.append({
                    "model": name,
                    "strategy": strategy,
                    "cv_pr_auc_mean": round(float(scores["test_ap"].mean()), 4),
                    "cv_pr_auc_std": round(float(scores["test_ap"].std(ddof=1)), 4),
                    "cv_roc_auc_mean": round(float(scores["test_roc_auc"].mean()), 4),
                    "cv_f1_mean": round(float(scores["test_f1"].mean()), 4),
                })

        # Tune LightGBM (raw) with exact Issue #4 search space
        lgbm_space = {
            "model__n_estimators": [100, 200],
            "model__num_leaves": [7, 15, 31],
            "model__learning_rate": [0.03, 0.08, 0.15],
            "model__min_child_samples": [20, 40],
        }
        search = RandomizedSearchCV(
            make_pipe("LightGBM", "raw"),
            lgbm_space,
            n_iter=6,
            scoring="average_precision",
            cv=cv,
            random_state=RANDOM_STATE,
            error_score="raise",
        )
        search.fit(X_train, y_train)
        best_est = search.best_estimator_
        oof_scores = cross_val_predict(best_est, X_train, y_train, cv=cv, method="predict_proba")[:, 1]
        threshold = _select_oof_threshold(y_train, oof_scores)
        test_proba = best_est.predict_proba(X_test)[:, 1]

        # Also evaluate Logistic Regression raw baseline on held-out test for comparison
        baseline_pipe = make_pipe("Logistic Regression", "raw").fit(X_train, y_train)
        baseline_proba = baseline_pipe.predict_proba(X_test)[:, 1]

        # PageValues ablation (reused winning hyperparameters)
        numeric_no_pv = [c for c in NUMERIC_FEATURES if c != "PageValues"]
        prep_no_pv = ColumnTransformer(
            transformers=[
                ("num", Pipeline([("scaler", RobustScaler())], memory=None), numeric_no_pv),
                (
                    "cat",
                    Pipeline(
                        [("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False, dtype=np.float64))],
                        memory=None,
                    ),
                    list(CATEGORICAL_FEATURES),
                ),
            ],
            remainder="drop",
            sparse_threshold=0.0,
            verbose_feature_names_out=False,
        )
        best_params = {k.removeprefix("model__"): v for k, v in search.best_params_.items()}
        ablation_pipe = Pipeline(
            [
                ("prep", prep_no_pv),
                ("model", LGBMClassifier(**best_params, verbosity=-1, n_jobs=1, random_state=RANDOM_STATE)),
            ],
            memory=None,
        )
        oof_abl = cross_val_predict(clone(ablation_pipe), X_train, y_train, cv=cv, method="predict_proba")[:, 1]
        thr_abl = _select_oof_threshold(y_train, oof_abl)
        ablation_pipe.fit(X_train, y_train)
        abl_proba = ablation_pipe.predict_proba(X_test)[:, 1]

    # Reproduction gate matching Issue #4 / #5 / #6
    winner_oof = _eval_binary(y_test, test_proba, threshold)
    assert abs(winner_oof["pr_auc"] - 0.7521) < 5e-4, f"Unexpected PR-AUC: {winner_oof}"
    assert abs(winner_oof["roc_auc"] - 0.9368) < 5e-4, f"Unexpected ROC-AUC: {winner_oof}"
    assert abs(winner_oof["f1"] - 0.6920) < 5e-4, f"Unexpected F1: {winner_oof}"

    tn, fp, fn, tp = confusion_matrix(y_test, test_proba >= threshold).ravel()

    # Global SHAP importance on held-out test matrix
    fitted_prep = best_est.named_steps["prep"]
    fitted_model = best_est.named_steps["model"]
    feature_names = get_feature_names(fitted_prep)
    X_test_t = pd.DataFrame(fitted_prep.transform(X_test), columns=feature_names, index=X_test.index)
    explainer = shap.TreeExplainer(fitted_model, model_output="raw")
    shap_vals = explainer(X_test_t)
    vals = shap_vals.values[:, :, 1] if shap_vals.values.ndim == 3 else shap_vals.values
    mean_abs_shap = np.abs(vals).mean(axis=0)
    top_idx = np.argsort(mean_abs_shap)[::-1][:15]
    top_shap = [
        {"feature": feature_names[i], "mean_abs_shap": round(float(mean_abs_shap[i]), 5)}
        for i in top_idx
    ]

    # Wrap add_features -> fitted_prep -> fitted_model so raw 17-col DataFrames work directly
    full_inference_pipeline = Pipeline(
        [
            ("fe", FunctionTransformer(add_features, validate=False)),
            ("prep", fitted_prep),
            ("model", fitted_model),
        ],
        memory=None,
    )

    metrics_payload = {
        "environment": {
            "python_version": platform.python_version(),
            "pandas_version": pd.__version__,
            "numpy_version": np.__version__,
            "sklearn_version": sklearn.__version__,
            "lightgbm_version": lightgbm.__version__,
            "xgboost_version": xgboost.__version__,
            "shap_version": shap.__version__,
            "joblib_version": joblib.__version__,
            "generated_by": "python -m src.export_artifacts",
        },
        "winner": {
            "name": "LightGBM (raw, tuned)",
            "best_params": best_params,
            "cv_pr_auc": round(float(search.best_score_), 4),
            "oof_threshold": float(threshold),
            "heldout_at_oof_threshold": winner_oof,
            "heldout_at_default_threshold": _eval_binary(y_test, test_proba, 0.5),
            "confusion_matrix_at_oof": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        },
        "baseline": {
            "name": "Logistic Regression (raw baseline)",
            "heldout_at_default_threshold": _eval_binary(y_test, baseline_proba, 0.5),
        },
        "pagevalues_ablation": {
            "full_model_at_oof": winner_oof,
            "without_pagevalues_at_oof": _eval_binary(y_test, abl_proba, thr_abl),
            "delta_pr_auc": round(float(_eval_binary(y_test, abl_proba, thr_abl)["pr_auc"] - winner_oof["pr_auc"]), 4),
            "delta_roc_auc": round(float(_eval_binary(y_test, abl_proba, thr_abl)["roc_auc"] - winner_oof["roc_auc"]), 4),
            "delta_f1": round(float(_eval_binary(y_test, abl_proba, thr_abl)["f1"] - winner_oof["f1"]), 4),
        },
        "cv_comparison": sorted(cv_rows, key=lambda r: r["cv_pr_auc_mean"], reverse=True),
        "top_global_shap_features": top_shap,
        "split_sizes": {
            "train_sessions": int(len(y_train)),
            "train_buyers": int(y_train.sum()),
            "test_sessions": int(len(y_test)),
            "test_buyers": int(y_test.sum()),
        },
    }
    return full_inference_pipeline, threshold, metrics_payload, top_shap


def _train_kmeans_and_profiles(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    y_train: pd.Series,
    y_test: pd.Series,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Reproduce Issue #6 K-Means segmentation, personas, and PCA scatter sample."""
    feats = list(BEHAVIORAL_FEATURES)
    train_b = X_train[feats]
    test_b = X_test[feats]

    def make_seg(k: int) -> Pipeline:
        return Pipeline(
            [
                ("log", FunctionTransformer(np.log1p, feature_names_out="one-to-one")),
                ("scale", StandardScaler()),
                ("cluster", KMeans(n_clusters=k, n_init=20, random_state=RANDOM_STATE)),
            ],
            memory=None,
        )

    candidates: dict[int, Pipeline] = {}
    selection_curve: list[dict[str, Any]] = []
    with threadpool_limits(limits=1):
        for k in range(2, 9):
            pipe = make_seg(k).fit(train_b)
            transformed = pipe[:-1].transform(train_b)
            labels = pipe.named_steps["cluster"].labels_
            sil = float(
                silhouette_score(
                    transformed,
                    labels,
                    sample_size=min(3000, len(labels)),
                    random_state=RANDOM_STATE,
                )
            )
            selection_curve.append({
                "k": k,
                "inertia": round(float(pipe.named_steps["cluster"].inertia_), 2),
                "silhouette": round(sil, 4),
            })
            candidates[k] = pipe

    best_k = sorted(selection_curve, key=lambda r: (-r["silhouette"], r["k"]))[0]["k"]
    segmenter = candidates[best_k]

    centers = pd.DataFrame(segmenter.named_steps["cluster"].cluster_centers_, columns=feats)
    signals = pd.DataFrame({
        "Quick Bouncers": centers[["BounceRates", "ExitRates"]].mean(axis=1)
        - centers[["ProductRelated", "ProductRelated_Duration"]].mean(axis=1),
        "Deep Researchers": centers[["Informational", "Informational_Duration"]].mean(axis=1),
        "Product Explorers": centers[["ProductRelated", "ProductRelated_Duration"]].mean(axis=1),
        "Administrative Browsers": centers[["Administrative", "Administrative_Duration"]].mean(axis=1),
        "High-Value Browsers": centers["PageValues"],
        "Casual Browsers": -centers.abs().mean(axis=1),
    })
    persona_names = {int(i): f"{signals.loc[i].idxmax()} (C{i})" for i in centers.index}

    train_labels = segmenter.predict(train_b)
    test_labels = segmenter.predict(test_b)
    scaled_train = segmenter[:-1].transform(train_b)

    def summarize(beh: pd.DataFrame, rev: pd.Series, labels: np.ndarray) -> list[dict[str, Any]]:
        frame = beh.assign(cluster=labels, Revenue=rev.to_numpy())
        out = []
        for cid, grp in frame.groupby("cluster"):
            cid_int = int(cid)
            out.append({
                "cluster_id": cid_int,
                "persona": persona_names[cid_int],
                "sessions": int(len(grp)),
                "buyers": int(grp["Revenue"].sum()),
                "conversion_rate_pct": round(float(100 * grp["Revenue"].mean()), 2),
                "feature_means": {c: round(float(grp[c].mean()), 4) for c in feats},
                "standardized_centers": {c: round(float(centers.loc[cid_int, c]), 4) for c in feats},
            })
        return out

    pca = PCA(n_components=2, random_state=RANDOM_STATE).fit(scaled_train)
    proj = pca.transform(scaled_train)
    rng = np.random.default_rng(RANDOM_STATE)
    sample_idx = rng.choice(len(proj), size=min(500, len(proj)), replace=False)
    pca_points = [
        {
            "pc1": round(float(proj[i, 0]), 4),
            "pc2": round(float(proj[i, 1]), 4),
            "cluster_id": int(train_labels[i]),
            "persona": persona_names[int(train_labels[i])],
            "revenue": int(y_train.iloc[i]),
        }
        for i in sample_idx
    ]

    kmeans_bundle = {
        "pipeline": segmenter,
        "features": list(feats),
        "persona_names": persona_names,
        "k": int(best_k),
        "sklearn_version": sklearn.__version__,
    }
    cluster_profiles = {
        "selected_k": int(best_k),
        "behavioral_features": list(feats),
        "retrospective_disclosure": (
            "PageValues is included as a clustering input per Issue #6, making these "
            "retrospective post-purchase personas whose conversion rates are partly definitional."
        ),
        "selection_curve": selection_curve,
        "train_clusters": summarize(train_b, y_train, train_labels),
        "test_clusters": summarize(test_b, y_test, test_labels),
        "pca": {
            "explained_variance_ratio": [round(float(v), 4) for v in pca.explained_variance_ratio_],
            "sample_points": pca_points,
        },
    }
    return kmeans_bundle, cluster_profiles


def _build_eda_summary(raw_df: pd.DataFrame, clean_df: pd.DataFrame) -> dict[str, Any]:
    """Compute grounded EDA aggregations for Dashboard (#11) and AI Assistant (#10)."""

    def group_conv(frame: pd.DataFrame, col: str, order: tuple[Any, ...] | None = None) -> list[dict[str, Any]]:
        grouped = frame.groupby(col, observed=True)[TARGET_COLUMN].agg(sessions="size", buyers="sum")
        if order is not None:
            grouped = grouped.reindex(list(order)).dropna()
        rows = []
        for key, row in grouped.iterrows():
            sessions = int(row["sessions"])
            buyers = int(row["buyers"])
            rows.append({
                "group": str(key),
                "sessions": sessions,
                "buyers": buyers,
                "conversion_rate_pct": round(100.0 * buyers / sessions, 2) if sessions else 0.0,
            })
        return rows

    pv_zero = raw_df[raw_df["PageValues"] == 0]
    pv_pos = raw_df[raw_df["PageValues"] > 0]

    heatmap = []
    for month in MONTH_ORDER:
        sub_m = raw_df[raw_df["Month"] == month]
        for vt in ("New_Visitor", "Returning_Visitor", "Other"):
            sub = sub_m[sub_m["VisitorType"] == vt]
            n = int(len(sub))
            b = int(sub[TARGET_COLUMN].sum())
            heatmap.append({
                "month": month,
                "visitor_type": vt,
                "sessions": n,
                "buyers": b,
                "conversion_rate_pct": round(100.0 * b / n, 2) if n else None,
            })

    return {
        "dataset_kpis": {
            "raw_rows": int(len(raw_df)),
            "deduplicated_rows": int(len(clean_df)),
            "exact_duplicates_removed": int(len(raw_df) - len(clean_df)),
            "raw_buyers": int(raw_df[TARGET_COLUMN].sum()),
            "raw_conversion_rate_pct": round(float(100 * raw_df[TARGET_COLUMN].mean()), 2),
            "deduplicated_conversion_rate_pct": round(float(100 * clean_df[TARGET_COLUMN].mean()), 2),
            "avg_page_values": round(float(raw_df["PageValues"].mean()), 2),
            "avg_bounce_rate": round(float(raw_df["BounceRates"].mean()), 4),
            "avg_exit_rate": round(float(raw_df["ExitRates"].mean()), 4),
            "avg_product_duration_sec": round(float(raw_df["ProductRelated_Duration"].mean()), 2),
        },
        "pagevalues_split": {
            "zero": {
                "sessions": int(len(pv_zero)),
                "buyers": int(pv_zero[TARGET_COLUMN].sum()),
                "conversion_rate_pct": round(float(100 * pv_zero[TARGET_COLUMN].mean()), 2),
            },
            "positive": {
                "sessions": int(len(pv_pos)),
                "buyers": int(pv_pos[TARGET_COLUMN].sum()),
                "conversion_rate_pct": round(float(100 * pv_pos[TARGET_COLUMN].mean()), 2),
            },
        },
        "by_month": group_conv(raw_df, "Month", MONTH_ORDER),
        "by_visitor_type": group_conv(raw_df, "VisitorType", ("Returning_Visitor", "New_Visitor", "Other")),
        "by_weekend": group_conv(raw_df, "Weekend", (False, True)),
        "by_special_day": group_conv(raw_df, "SpecialDay"),
        "by_traffic_type": group_conv(raw_df, "TrafficType"),
        "by_region": group_conv(raw_df, "Region"),
        "month_x_visitor_type": heatmap,
    }


def _build_feature_schema(clean_df: pd.DataFrame) -> dict[str, Any]:
    """Build input validation ranges, categories, defaults, and What-If presets."""
    numeric_schema: dict[str, Any] = {}
    for col in RAW_NUMERIC_FEATURES:
        s = clean_df[col]
        is_int = col in {"Administrative", "Informational", "ProductRelated"}
        numeric_schema[col] = {
            "dtype": "int" if is_int else "float",
            "min": float(s.min()),
            "p5": round(float(s.quantile(0.05)), 4),
            "median": round(float(s.median()), 4),
            "p95": round(float(s.quantile(0.95)), 4),
            "max": float(s.max()),
            "default": int(round(float(s.median()))) if is_int else round(float(s.median()), 4),
        }

    categorical_schema: dict[str, Any] = {}
    for col in CATEGORICAL_FEATURES:
        vals = clean_df[col].unique().tolist()
        if col == "Month":
            allowed: list[Any] = list(MONTH_ORDER)
        elif col == "Weekend":
            allowed = [False, True]
        elif col == "VisitorType":
            allowed = ["Returning_Visitor", "New_Visitor", "Other"]
        else:
            allowed = sorted(int(v) for v in vals)
        mode_val = clean_df[col].mode().iloc[0]
        if isinstance(mode_val, (np.bool_, bool)):
            default_val: Any = bool(mode_val)
        elif isinstance(mode_val, (np.integer, int)):
            default_val = int(mode_val)
        else:
            default_val = str(mode_val)
        categorical_schema[col] = {
            "dtype": "bool" if col == "Weekend" else ("str" if col in {"Month", "VisitorType"} else "int"),
            "allowed_values": allowed,
            "default": default_val,
        }

    base_session = {
        "Administrative": 2,
        "Administrative_Duration": 60.0,
        "Informational": 0,
        "Informational_Duration": 0.0,
        "ProductRelated": 18,
        "ProductRelated_Duration": 600.0,
        "BounceRates": 0.02,
        "ExitRates": 0.04,
        "PageValues": 0.0,
        "SpecialDay": 0.0,
        "Month": "Mar",
        "OperatingSystems": 2,
        "Browser": 2,
        "Region": 1,
        "TrafficType": 2,
        "VisitorType": "New_Visitor",
        "Weekend": False,
    }

    return {
        "raw_input_columns": list(RAW_INPUT_COLUMNS),
        "numeric_features": numeric_schema,
        "categorical_features": categorical_schema,
        "what_if_presets": [
            {
                "id": "bounce_reduction",
                "name": "Bounce & Exit Rate Reduction",
                "description": "Reduce high bounce/exit rates on a struggling landing session.",
                "baseline": {**base_session, "BounceRates": 0.15, "ExitRates": 0.18, "PageValues": 5.0},
                "modified": {**base_session, "BounceRates": 0.01, "ExitRates": 0.02, "PageValues": 5.0},
            },
            {
                "id": "high_value_discovery",
                "name": "High-Value Product Discovery",
                "description": "Increase PageValues and product engagement duration.",
                "baseline": {**base_session, "PageValues": 0.0, "ProductRelated": 8, "ProductRelated_Duration": 120.0},
                "modified": {**base_session, "PageValues": 25.0, "ProductRelated": 35, "ProductRelated_Duration": 1500.0},
            },
            {
                "id": "peak_season_returning",
                "name": "Peak-Season Returning Visitor",
                "description": "Compare off-peak weekday New Visitor vs. November Weekend Returning Visitor.",
                "baseline": {**base_session, "Month": "Mar", "VisitorType": "New_Visitor", "Weekend": False, "PageValues": 12.0},
                "modified": {**base_session, "Month": "Nov", "VisitorType": "Returning_Visitor", "Weekend": True, "PageValues": 12.0},
            },
        ],
    }


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def export_all() -> None:
    """Run full reproducible export of all 6 artifacts into ``artifacts/``."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    raw_df = load_dataset(drop_duplicates=False)
    clean_df = load_dataset(drop_duplicates=True)
    featured_df = add_features(clean_df)
    X_train, X_test, y_train, y_test = split_dataset(featured_df)

    full_pipeline, threshold, metrics_payload, _ = _train_and_verify_classifier(
        X_train, X_test, y_train, y_test
    )
    kmeans_bundle, cluster_profiles = _train_kmeans_and_profiles(
        X_train, X_test, y_train, y_test
    )
    eda_summary = _build_eda_summary(raw_df, clean_df)
    feature_schema = _build_feature_schema(clean_df)

    classifier_bundle = {
        "pipeline": full_pipeline,
        "threshold": float(threshold),
        "raw_input_columns": list(RAW_INPUT_COLUMNS),
        "transformed_feature_names": get_feature_names(full_pipeline.named_steps["prep"]),
        "model_name": "LightGBM (raw, tuned)",
        "sklearn_version": sklearn.__version__,
        "lightgbm_version": lightgbm.__version__,
    }

    joblib.dump(classifier_bundle, ARTIFACTS_DIR / "classifier_pipeline.joblib", compress=3)
    joblib.dump(kmeans_bundle, ARTIFACTS_DIR / "kmeans_pipeline.joblib", compress=3)
    _write_json(ARTIFACTS_DIR / "metrics.json", metrics_payload)
    _write_json(ARTIFACTS_DIR / "eda_summary.json", eda_summary)
    _write_json(ARTIFACTS_DIR / "cluster_profiles.json", cluster_profiles)
    _write_json(ARTIFACTS_DIR / "feature_schema.json", feature_schema)

    total_kb = sum(p.stat().st_size for p in ARTIFACTS_DIR.iterdir() if p.is_file()) / 1024
    print(f"Exported all 6 production artifacts into artifacts/ (total dir size: {total_kb:.1f} KB).")


if __name__ == "__main__":
    export_all()
