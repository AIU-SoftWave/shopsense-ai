"""Tool-grounded Smart Data Mining Assistant (Issue #10 — Bonus Task 1).

Grounds every natural-language answer in the exported JSON artifacts via
shared Python query tools. Uses the Gemini REST API (function calling) when
``GEMINI_API_KEY`` is configured and falls back cleanly to a deterministic
artifact-backed router when no key is set or the API is unavailable.
"""

from __future__ import annotations

from dataclasses import dataclass
import http.client
import json
import logging
import os
import re
import time
from typing import Any, Callable, Literal

from app.schemas import ArtifactSource, ChatEvidence, ChatMessage, ChatResponse
from app.services.ml_service import MLService, service

logger = logging.getLogger(__name__)

EDA_ARTIFACT: ArtifactSource = "eda_summary.json"
METRICS_ARTIFACT: ArtifactSource = "metrics.json"
CLUSTERS_ARTIFACT: ArtifactSource = "cluster_profiles.json"

GEMINI_HOST = "generativelanguage.googleapis.com"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_TOTAL_TIMEOUT_SEC = 25.0
GEMINI_MAX_OUTPUT_TOKENS = 2048
MAX_TOOL_ROUNDS = 3
_MODEL_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_CURRENCY_RE = re.compile(r"(?:[$€£]\s*\d|\b\d+(?:[.,]\d+)?\s*(?:usd|dollars?)\b)", re.IGNORECASE)
_OUT_OF_SCOPE_RE = re.compile(
    r"\b(?:usd|dollars?|currency|prices?|order\s+value|average\s+order|"
    r"age|gender|demographics?|skus?|product\s+names?|weather|bitcoin|stocks?|recipes?)\b",
    re.IGNORECASE,
)

OUT_OF_SCOPE_NOTE = (
    "**Dataset scope note:** The UCI Online Shoppers dataset only records **17 session behavioral "
    "and context attributes** plus a binary **Revenue (`True` / `False`)** label — it does **not** "
    "include monetary order amounts (USD/prices), product names/SKUs, or customer demographics."
)

MONTH_ALIASES: dict[str, str] = {
    "feb": "Feb",
    "february": "Feb",
    "mar": "Mar",
    "march": "Mar",
    "may": "May",
    "jun": "June",
    "june": "June",
    "jul": "Jul",
    "july": "Jul",
    "aug": "Aug",
    "august": "Aug",
    "sep": "Sep",
    "sept": "Sep",
    "september": "Sep",
    "oct": "Oct",
    "october": "Oct",
    "nov": "Nov",
    "november": "Nov",
    "dec": "Dec",
    "december": "Dec",
}

MONTH_CONTEXT_WORDS: tuple[str, ...] = (
    "month",
    "conversion",
    "convert",
    "rate",
    "season",
    "buyers",
    "sessions",
    "sales",
    "highest",
    "lowest",
    "best",
    "worst",
    "february",
    "march",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
)

SYSTEM_INSTRUCTION = (
    "You are ShopSense AI, a grounded Data Mining assistant for the UCI Online Shoppers "
    "Purchasing Intention project (12,330 sessions, 17 behavioral/session features, binary Revenue).\n"
    "Rules you must strictly follow:\n"
    "1. Always call the provided data tools before stating any statistic or number.\n"
    "2. Cite ONLY exact numbers returned by the tool outputs; never invent, estimate, or extrapolate.\n"
    "3. Whenever discussing K-Means cluster conversion rates, include the retrospective caveat that "
    "PageValues is a clustering input so conversion differences are partly definitional.\n"
    "4. If the user greets you or asks what this project/dataset is, call get_dataset_overview, "
    "give a concise friendly overview of ShopSense AI and the UCI dataset, and suggest a few analytical questions as bullet points.\n"
    "5. If the user asks about anything outside the UCI dataset (such as USD/dollar order values, "
    "product names/SKUs, customer demographics, or unrelated general trivia), explicitly state that "
    "the project dataset does not contain that information and do not guess."
)

TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "name": "get_dataset_overview",
        "description": "Get overall UCI dataset KPIs, the 17 raw feature names, PageValues zero vs positive split, and train/test split sizes.",
    },
    {
        "name": "get_monthly_conversion",
        "description": "Get conversion rates by month (ranked highest to lowest) and optional month x visitor type detail.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "month": {
                    "type": "STRING",
                    "description": "Optional month filter (e.g. Feb, Mar, May, June, Jul, Aug, Sep, Oct, Nov, Dec).",
                }
            },
        },
    },
    {
        "name": "get_visitor_type_stats",
        "description": "Get conversion stats by VisitorType, Weekend vs weekday, and SpecialDay proximity.",
    },
    {
        "name": "get_traffic_and_region_stats",
        "description": "Get top traffic types and regional conversion breakdowns.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "top_n": {
                    "type": "INTEGER",
                    "description": "Number of top traffic types to return (1-20, default 5).",
                }
            },
        },
    },
    {
        "name": "get_model_comparison",
        "description": "Get tuned LightGBM vs Logistic Regression baseline metrics, 12-row CV table, confusion matrix, and PageValues ablation.",
    },
    {
        "name": "get_cluster_summary",
        "description": "Get K-Means k=3 cluster profiles, silhouette curve, feature means, and retrospective PageValues disclosure.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "cluster_id": {
                    "type": "INTEGER",
                    "description": "Optional cluster ID filter (0, 1, or 2).",
                }
            },
        },
    },
    {
        "name": "get_top_features",
        "description": "Get top global SHAP feature drivers and PageValues ablation impact.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "top_n": {
                    "type": "INTEGER",
                    "description": "Number of top SHAP features to return (1-15, default 10).",
                }
            },
        },
    },
]


def _clamp_int(value: Any, default: int, low: int, high: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, parsed))


def _normalize_month(month: str | None) -> str | None:
    if not month or not isinstance(month, str):
        return None
    return MONTH_ALIASES.get(month.strip().lower())


def _record_float(val: float, ints: set[int], floats: list[float]) -> None:
    floats.append(val)
    if val.is_integer():
        ints.add(int(val))
    if 0.0 < val <= 1.0:
        floats.append(val * 100.0)


def _collect_numbers(obj: Any, ints: set[int], floats: list[float]) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, int):
        ints.add(abs(obj))
        floats.append(float(abs(obj)))
        return
    if isinstance(obj, float):
        _record_float(abs(obj), ints, floats)
        return
    if isinstance(obj, dict):
        for key, value in obj.items():
            # Selection-curve k values are valid only in explicit k expressions,
            # not as generic evidence for unrelated claims such as "4 personas".
            if key != "k":
                _collect_numbers(value, ints, floats)
        return
    if isinstance(obj, list):
        for item in obj:
            _collect_numbers(item, ints, floats)


def _is_numeric(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _collect_named_numbers(obj: Any, field_names: set[str], out: set[float]) -> None:
    """Collect numeric values for specific fields without widening the general allowlist."""
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key in field_names and _is_numeric(value):
                out.add(abs(float(value)))
            else:
                _collect_named_numbers(value, field_names, out)
    elif isinstance(obj, list):
        for item in obj:
            _collect_named_numbers(item, field_names, out)


_NUMBER_RE = re.compile(r"(?<![\w.])(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)")
_MULTIPLIER_SUFFIX_RE = re.compile(r"^\s*[x×](?![a-z])", re.IGNORECASE)
_FOLD_SUFFIX_RE = re.compile(r"^\s*-\s*fold(?![a-z])", re.IGNORECASE)
_ATTACHED_ALPHA_RE = re.compile(r"^[A-Za-z]+")
_ORDERED_MARKER_RE = re.compile(r"(?m)^\s*\d+[.)]\s+")
_K_FROM_RANGE_RE = re.compile(
    r"\bk(?:\s+values?)?\s+(?:from|in)\s+(\d+)(?![\w.])\s*(?:to|through|[-–—])\s*(\d+)(?![\w.])",
    re.IGNORECASE,
)
_K_EQ_RANGE_RE = re.compile(
    r"\bk\s*[=:]\s*(\d+)(?![\w.])\s*(?:to|through|[-–—])\s*(\d+)(?![\w.])",
    re.IGNORECASE,
)
_K_VALUE_RE = re.compile(r"\bk(?:\s*[=:]\s*|\s+)(\d+)(?![\w.])", re.IGNORECASE)


@dataclass(frozen=True)
class _GroundingAllowlist:
    ints: set[int]
    floats: list[float]
    ratios: set[float]
    folds: set[float]


def _is_float_token_grounded(raw: str, allowed_floats: list[float] | set[float]) -> bool:
    val = float(raw)
    tol = 0.06 if "." in raw and len(raw.split(".", 1)[1]) == 1 else 0.02
    return any(abs(val - allowed) <= tol for allowed in allowed_floats)


def _is_token_grounded(raw: str, allowed_ints: set[int], allowed_floats: list[float]) -> bool:
    if "." in raw:
        return _is_float_token_grounded(raw, allowed_floats)
    return int(raw) in allowed_ints


def _check_number_match(raw: str, tail: str, allowlist: _GroundingAllowlist) -> bool:
    if _MULTIPLIER_SUFFIX_RE.match(tail):
        return _is_float_token_grounded(raw, allowlist.ratios)
    if _FOLD_SUFFIX_RE.match(tail):
        return "." not in raw and float(raw) in allowlist.folds
    alpha = _ATTACHED_ALPHA_RE.match(tail)
    if alpha:
        if alpha.group(0).lower() in {"s", "pp"}:
            return _is_token_grounded(raw, allowlist.ints, allowlist.floats)
        return False
    return _is_token_grounded(raw, allowlist.ints, allowlist.floats)


def _scrub_grounded_k_references(text: str, allowed_k_values: set[float]) -> str | None:
    scrubbed = text
    for pattern in (_K_FROM_RANGE_RE, _K_EQ_RANGE_RE, _K_VALUE_RE):
        for match in pattern.finditer(scrubbed):
            if any(float(value) not in allowed_k_values for value in match.groups()):
                logger.warning("Gemini answer rejected on ungrounded k value: %s", match.group(0))
                return None
        scrubbed = pattern.sub(" ", scrubbed)
    return scrubbed


def _verify_grounded_answer(text: str, tool_results: list[dict[str, Any]]) -> bool:
    """Verify no currency figures or ungrounded numbers were hallucinated."""
    if _CURRENCY_RE.search(text):
        logger.warning("Gemini answer rejected by currency check")
        return False

    allowed_ints: set[int] = set()
    allowed_floats: list[float] = []
    _collect_numbers(tool_results, allowed_ints, allowed_floats)
    allowed_ratios: set[float] = set()
    allowed_folds: set[float] = set()
    allowed_k_values: set[float] = set()
    _collect_named_numbers(tool_results, {"ratio_vs_overall"}, allowed_ratios)
    _collect_named_numbers(tool_results, {"cv_fold_count"}, allowed_folds)
    _collect_named_numbers(tool_results, {"k"}, allowed_k_values)
    allowlist = _GroundingAllowlist(
        ints=allowed_ints,
        floats=allowed_floats,
        ratios=allowed_ratios,
        folds=allowed_folds,
    )

    scrubbed = _ORDERED_MARKER_RE.sub("", text)
    scrubbed = _scrub_grounded_k_references(scrubbed, allowed_k_values)
    if scrubbed is None:
        return False

    for match in _NUMBER_RE.finditer(scrubbed):
        raw = match.group(0).replace(",", "")
        tail = scrubbed[match.end():]
        if not _check_number_match(raw, tail, allowlist):
            logger.warning("Gemini answer rejected on ungrounded number: %s", match.group(0))
            return False
    return True


class AIAssistantService:
    """Grounded natural-language assistant over ShopSense AI project artifacts."""

    def __init__(self, ml_service: MLService = service) -> None:
        self._ml = ml_service

    # ---- configuration ---------------------------------------------------
    @staticmethod
    def configured_mode() -> Literal["gemini", "fallback"]:
        return "gemini" if os.getenv("GEMINI_API_KEY", "").strip() else "fallback"

    @staticmethod
    def _gemini_model() -> str:
        raw = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip()
        if raw and _MODEL_NAME_RE.fullmatch(raw):
            return raw
        return DEFAULT_GEMINI_MODEL

    # ---- grounded query tools --------------------------------------------
    def get_dataset_overview(self) -> tuple[dict[str, Any], ArtifactSource, str]:
        ov = self._ml.overview()
        eda = ov["eda_summary"]
        kpis = eda["dataset_kpis"]
        pv_split = eda["pagevalues_split"]
        splits = ov["metrics"]["split_sizes"]
        columns = ov["feature_schema"]["raw_input_columns"]
        cluster_count = int(self._ml.segments()["selected_k"])
        data = {
            "dataset_kpis": kpis,
            "pagevalues_split": pv_split,
            "split_sizes": splits,
            "raw_input_columns": columns,
            "feature_count": len(columns),
            "month_count": len(eda["by_month"]),
            "cluster_count": cluster_count,
            "zero_threshold": 0,
        }
        summary = (
            f"Raw={kpis['raw_rows']} ({kpis['raw_buyers']} buyers, {kpis['raw_conversion_rate_pct']}%), "
            f"Dedup={kpis['deduplicated_rows']} ({kpis['deduplicated_conversion_rate_pct']}%), "
            f"Train/Test={splits['train_sessions']}/{splits['test_sessions']}, {len(columns)} features"
        )
        return data, EDA_ARTIFACT, summary

    def get_monthly_conversion(self, month: str | None = None) -> tuple[dict[str, Any], ArtifactSource, str]:
        ov = self._ml.overview()
        eda = ov["eda_summary"]
        overall = float(eda["dataset_kpis"]["raw_conversion_rate_pct"])
        ranked = sorted(eda["by_month"], key=lambda r: float(r["conversion_rate_pct"]), reverse=True)
        highest = ranked[0]
        lowest = ranked[-1]
        data: dict[str, Any] = {
            "by_month_ranked": ranked,
            "month_count": len(ranked),
            "highest_month": highest,
            "lowest_month": lowest,
            "overall_raw_conversion_rate_pct": overall,
            "delta_vs_overall_pp": round(float(highest["conversion_rate_pct"]) - overall, 2),
            "ratio_vs_overall": round(float(highest["conversion_rate_pct"]) / overall, 2),
        }
        canonical = _normalize_month(month)
        if canonical:
            match = next((r for r in ranked if r["group"] == canonical), None)
            if match is not None:
                data["selected_month"] = match
                data["selected_month_by_visitor_type"] = [
                    r for r in eda["month_x_visitor_type"] if r["month"] == canonical
                ]
        summary = (
            f"Highest={highest['group']} ({highest['conversion_rate_pct']}%, "
            f"{highest['buyers']}/{highest['sessions']}), "
            f"Lowest={lowest['group']} ({lowest['conversion_rate_pct']}%), Overall={overall}%"
        )
        return data, EDA_ARTIFACT, summary

    def get_visitor_type_stats(self) -> tuple[dict[str, Any], ArtifactSource, str]:
        eda = self._ml.overview()["eda_summary"]
        by_vt = eda["by_visitor_type"]
        rates = {r["group"]: float(r["conversion_rate_pct"]) for r in by_vt}
        diff_pp = round(rates.get("New_Visitor", 0.0) - rates.get("Returning_Visitor", 0.0), 2)
        data = {
            "by_visitor_type": by_vt,
            "new_vs_returning_diff_pp": diff_pp,
            "by_weekend": eda["by_weekend"],
            "by_special_day": eda["by_special_day"],
        }
        summary = (
            f"New_Visitor={rates.get('New_Visitor')}%, "
            f"Returning_Visitor={rates.get('Returning_Visitor')}% (+{diff_pp} pp)"
        )
        return data, EDA_ARTIFACT, summary

    def get_traffic_and_region_stats(self, top_n: int = 5) -> tuple[dict[str, Any], ArtifactSource, str]:
        n = _clamp_int(top_n, default=5, low=1, high=20)
        eda = self._ml.overview()["eda_summary"]
        traffic = eda["by_traffic_type"]
        by_volume = sorted(traffic, key=lambda r: int(r["sessions"]), reverse=True)[:n]
        meaningful = [r for r in traffic if int(r["sessions"]) >= 50]
        by_rate = sorted(meaningful, key=lambda r: float(r["conversion_rate_pct"]), reverse=True)[:n]
        regions = sorted(eda["by_region"], key=lambda r: float(r["conversion_rate_pct"]), reverse=True)
        data = {
            "top_traffic_by_sessions": by_volume,
            "top_traffic_by_conversion_min50_sessions": by_rate,
            "by_region_ranked": regions,
        }
        summary = (
            f"Top volume TrafficType={by_volume[0]['group']} ({by_volume[0]['sessions']} sessions, "
            f"{by_volume[0]['conversion_rate_pct']}%), Top rate={by_rate[0]['group']} ({by_rate[0]['conversion_rate_pct']}%)"
        )
        return data, EDA_ARTIFACT, summary

    def get_model_comparison(self) -> tuple[dict[str, Any], ArtifactSource, str]:
        metrics = self._ml.overview()["metrics"]
        winner = metrics["winner"]
        baseline = metrics["baseline"]
        w_oof = winner["heldout_at_oof_threshold"]
        b_def = baseline["heldout_at_default_threshold"]
        gains = {
            metric: round(float(w_oof[metric]) - float(b_def[metric]), 4)
            for metric in ("pr_auc", "roc_auc", "f1", "recall", "precision")
        }
        data = {
            "winner": winner,
            "baseline": baseline,
            "gains_at_oof_vs_baseline": gains,
            "cv_comparison": metrics["cv_comparison"],
            "cv_fold_count": 5,
            "cv_comparison_count": len(metrics["cv_comparison"]),
            "pagevalues_ablation": metrics["pagevalues_ablation"],
        }
        summary = (
            f"Winner={winner['name']} PR-AUC={w_oof['pr_auc']}, F1={w_oof['f1']}, ROC-AUC={w_oof['roc_auc']} "
            f"vs Baseline PR-AUC={b_def['pr_auc']}, F1={b_def['f1']}"
        )
        return data, METRICS_ARTIFACT, summary

    def get_cluster_summary(self, cluster_id: int | None = None) -> tuple[dict[str, Any], ArtifactSource, str]:
        seg = self._ml.segments()
        selected_k = int(seg["selected_k"])
        sil = next((c["silhouette"] for c in seg["selection_curve"] if int(c["k"]) == selected_k), None)
        train_clusters = seg["train_clusters"]
        test_clusters = seg["test_clusters"]
        highest_train = max(train_clusters, key=lambda c: float(c["conversion_rate_pct"]))

        if cluster_id is not None and cluster_id in {0, 1, 2}:
            train_clusters = [c for c in train_clusters if int(c["cluster_id"]) == cluster_id]
            test_clusters = [c for c in test_clusters if int(c["cluster_id"]) == cluster_id]

        data = {
            "selected_k": selected_k,
            "cluster_count": selected_k,
            "silhouette_at_selected_k": sil,
            "selection_curve": seg["selection_curve"],
            "evaluated_k_range": "2-8",
            "train_clusters": train_clusters,
            "test_clusters": test_clusters,
            "highest_converting_train_cluster": highest_train["persona"],
            "retrospective_disclosure": seg["retrospective_disclosure"],
        }
        summary = (
            f"k={selected_k} (silhouette={sil}), Top={highest_train['persona']} "
            f"({highest_train['conversion_rate_pct']}% train)"
        )
        return data, CLUSTERS_ARTIFACT, summary

    def get_top_features(self, top_n: int = 10) -> tuple[dict[str, Any], ArtifactSource, str]:
        n = _clamp_int(top_n, default=10, low=1, high=15)
        metrics = self._ml.overview()["metrics"]
        features = metrics["top_global_shap_features"][:n]
        ablation = metrics["pagevalues_ablation"]
        data = {
            "top_global_shap_features": features,
            "returned_feature_count": len(features),
            "total_ranked_shap_features": len(metrics["top_global_shap_features"]),
            "pagevalues_ablation": ablation,
        }
        top1 = features[0]
        summary = (
            f"Top SHAP={top1['feature']} ({top1['mean_abs_shap']}), "
            f"Ablation delta PR-AUC={ablation['delta_pr_auc']}, F1={ablation['delta_f1']}"
        )
        return data, METRICS_ARTIFACT, summary

    # ---- tool dispatch ---------------------------------------------------
    def _execute_tool(self, name: str, args: dict[str, Any] | None) -> tuple[dict[str, Any], ArtifactSource, str]:
        a = args or {}
        dispatch: dict[str, Callable[[], tuple[dict[str, Any], ArtifactSource, str]]] = {
            "get_dataset_overview": self.get_dataset_overview,
            "get_monthly_conversion": lambda: self.get_monthly_conversion(a.get("month")),
            "get_visitor_type_stats": self.get_visitor_type_stats,
            "get_traffic_and_region_stats": lambda: self.get_traffic_and_region_stats(a.get("top_n", 5)),
            "get_model_comparison": self.get_model_comparison,
            "get_cluster_summary": lambda: self.get_cluster_summary(
                int(a["cluster_id"]) if a.get("cluster_id") is not None else None
            ),
            "get_top_features": lambda: self.get_top_features(a.get("top_n", 10)),
        }
        handler = dispatch.get(name)
        if handler is None:
            raise ValueError(f"Unknown tool: {name}")
        return handler()

    # ---- public entrypoint -----------------------------------------------
    def answer(self, message: str, history: list[ChatMessage] | None = None) -> ChatResponse:
        # Ensure artifacts are loaded before any response (raises ArtifactsNotReady -> 503).
        self._ml.overview()
        self._ml.segments()

        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if api_key:
            try:
                return self._call_gemini_grounded(message, history or [], api_key)
            except (http.client.HTTPException, OSError, ValueError, KeyError, TypeError) as exc:
                logger.warning("Falling back from Gemini (%s)", type(exc).__name__)
                return self._answer_fallback(message, fallback_reason="gemini_unavailable")
        return self._answer_fallback(message, fallback_reason=None)

    # ---- Gemini REST function calling ------------------------------------
    def _post_gemini(self, model: str, api_key: str, payload: dict[str, Any], timeout: float) -> dict[str, Any]:
        conn = http.client.HTTPSConnection(GEMINI_HOST, timeout=timeout)
        try:
            body = json.dumps(payload).encode("utf-8")
            headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
            conn.request("POST", f"/v1beta/models/{model}:generateContent", body=body, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8", errors="replace")
            if resp.status >= 400:
                logger.warning("Gemini API error: model=%s status=%d body=%s", model, resp.status, raw[:300])
                raise http.client.HTTPException(f"Gemini HTTP {resp.status}")
            return json.loads(raw)
        finally:
            conn.close()

    def _call_gemini_grounded(self, message: str, history: list[ChatMessage], api_key: str) -> ChatResponse:
        q = message.lower()
        if _is_out_of_scope(q) and not _has_in_scope_analytics(q):
            return _out_of_scope_response(mode="gemini", model=self._gemini_model(), fallback_reason=None)

        model = self._gemini_model()
        contents: list[dict[str, Any]] = [
            {"role": "model" if item.role == "assistant" else "user", "parts": [{"text": item.content}]}
            for item in history[-10:]
        ]
        contents.append({"role": "user", "parts": [{"text": message}]})

        sources: list[ArtifactSource] = []
        tools_used: list[str] = []
        evidence: list[ChatEvidence] = []
        tool_results: list[dict[str, Any]] = []
        deadline = time.monotonic() + GEMINI_TOTAL_TIMEOUT_SEC

        for _ in range(MAX_TOOL_ROUNDS):
            remaining = deadline - time.monotonic()
            if remaining <= 0.5:
                raise TimeoutError("Gemini request deadline exceeded")
            payload = {
                "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
                "contents": contents,
                "tools": [{"functionDeclarations": TOOL_DECLARATIONS}],
                "generationConfig": {
                    "temperature": 0.1,
                    "maxOutputTokens": GEMINI_MAX_OUTPUT_TOKENS,
                },
            }
            data = self._post_gemini(model, api_key, payload, timeout=remaining)
            parts = _extract_parts(data)
            calls = [p["functionCall"] for p in parts if "functionCall" in p]
            if not calls:
                text = "\n".join(p["text"] for p in parts if isinstance(p.get("text"), str)).strip()
                if not text:
                    raise ValueError("Empty Gemini text")
                return self._finalize_gemini_response(
                    message, q, text, model, sources, tools_used, evidence, tool_results
                )

            contents.append({"role": "model", "parts": parts})
            response_parts = self._run_gemini_calls(calls, sources, tools_used, evidence, tool_results)
            contents.append({"role": "user", "parts": response_parts})

        raise ValueError("Exceeded max Gemini tool rounds")

    def _finalize_gemini_response(
        self,
        message: str,
        q: str,
        text: str,
        model: str,
        sources: list[ArtifactSource],
        tools_used: list[str],
        evidence: list[ChatEvidence],
        tool_results: list[dict[str, Any]],
    ) -> ChatResponse:
        if not tools_used:
            return _unverified_model_response(model)

        if not _verify_grounded_answer(text, tool_results):
            logger.warning("Gemini answer failed numeric/currency verification; falling back deterministically")
            return self._answer_fallback(message, fallback_reason="unverified_model_output")

        final_text = text
        if _is_out_of_scope(q) and not _mentions_scope_limit(text.lower()):
            final_text = f"{OUT_OF_SCOPE_NOTE}\n\n{text}"

        return ChatResponse(
            answer=final_text,
            mode="gemini",
            model=model,
            sources=sources,
            tools_used=tools_used,
            evidence=evidence,
            grounded=True,
            fallback_reason=None,
        )

    def _run_gemini_calls(
        self,
        calls: list[dict[str, Any]],
        sources: list[ArtifactSource],
        tools_used: list[str],
        evidence: list[ChatEvidence],
        tool_results: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        response_parts: list[dict[str, Any]] = []
        for call in calls:
            name = str(call.get("name", ""))
            args = call.get("args") if isinstance(call.get("args"), dict) else {}
            result, artifact, summary = self._execute_tool(name, args)
            tool_results.append(result)
            if artifact not in sources:
                sources.append(artifact)
            if name not in tools_used:
                tools_used.append(name)
            ev = ChatEvidence(artifact=artifact, tool=name, summary=summary)
            if ev not in evidence:
                evidence.append(ev)
            fr: dict[str, Any] = {"name": name, "response": {"result": result}}
            if call.get("id"):
                fr["id"] = call["id"]
            response_parts.append({"functionResponse": fr})
        return response_parts

    # ---- deterministic fallback router -----------------------------------
    def _answer_fallback(self, message: str, fallback_reason: str | None) -> ChatResponse:
        q = message.lower()
        out_of_scope = _is_out_of_scope(q)
        if out_of_scope and not _has_in_scope_analytics(q):
            return _out_of_scope_response(mode="fallback", model=None, fallback_reason=fallback_reason)

        sections, sources, tools_used, evidence = self._route_fallback_intents(q)
        if not sections:
            return _out_of_scope_response(mode="fallback", model=None, fallback_reason=fallback_reason)

        if out_of_scope:
            sections.insert(0, OUT_OF_SCOPE_NOTE)

        return ChatResponse(
            answer="\n\n".join(sections),
            mode="fallback",
            model=None,
            sources=sources,
            tools_used=tools_used,
            evidence=evidence,
            grounded=True,
            fallback_reason=fallback_reason,
        )

    def _route_fallback_intents(
        self, q: str
    ) -> tuple[list[str], list[ArtifactSource], list[str], list[ChatEvidence]]:
        rec = _FallbackRecorder()

        matched_month = _detect_month_in_text(q)
        if matched_month or _has_any(q, ("month", "season", "highest conversion", "lowest conversion", "best month", "worst month")):
            m_data, m_art, m_sum = self.get_monthly_conversion(matched_month)
            ov_data, ov_art, ov_sum = self.get_dataset_overview()
            rec.add("get_monthly_conversion", m_art, m_sum, _format_monthly_answer(m_data))
            rec.add("get_dataset_overview", ov_art, ov_sum, None)

        if _has_model_intent(q):
            data, art, sum_txt = self.get_model_comparison()
            rec.add("get_model_comparison", art, sum_txt, _format_model_answer(data))

        self._route_cluster_intent(q, rec)

        if _has_shap_intent(q):
            f_data, f_art, f_sum = self.get_top_features()
            ov_data, ov_art, ov_sum = self.get_dataset_overview()
            rec.add("get_top_features", f_art, f_sum, _format_features_answer(f_data, ov_data))
            rec.add("get_dataset_overview", ov_art, ov_sum, None)

        if _has_any(q, ("visitor", "returning", "new visitor", "weekend", "weekday", "special day", "holiday")):
            data, art, sum_txt = self.get_visitor_type_stats()
            rec.add("get_visitor_type_stats", art, sum_txt, _format_visitor_answer(data))

        if _has_any(q, ("traffic", "region", "channel")):
            data, art, sum_txt = self.get_traffic_and_region_stats()
            rec.add("get_traffic_and_region_stats", art, sum_txt, _format_traffic_region_answer(data))

        self._route_overview_or_greeting(q, rec)
        return rec.sections, rec.sources, rec.tools_used, rec.evidence

    def _route_cluster_intent(self, q: str, rec: _FallbackRecorder) -> None:
        want_profiles = _has_cluster_intent(q)
        want_selection = _has_cluster_selection_intent(q)
        if not (want_profiles or want_selection):
            return
        data, art, sum_txt = self.get_cluster_summary()
        parts: list[str] = []
        if want_profiles:
            parts.append(_format_cluster_answer(data))
        if want_selection:
            parts.append(_format_cluster_selection_answer(data))
        rec.add("get_cluster_summary", art, sum_txt, "\n\n".join(parts))

    def _route_overview_or_greeting(self, q: str, rec: _FallbackRecorder) -> None:
        if rec.sections:
            return
        if _has_overview_intent(q):
            data, art, sum_txt = self.get_dataset_overview()
            rec.add("get_dataset_overview", art, sum_txt, _format_overview_answer(data))
            return
        if _is_greeting(q):
            data, art, sum_txt = self.get_dataset_overview()
            welcome = (
                "Hi! I'm **ShopSense AI**, grounded in the UCI Online Shoppers dataset, "
                "LightGBM model metrics, and K-Means personas.\n\n" + _format_overview_answer(data)
            )
            rec.add("get_dataset_overview", art, sum_txt, welcome)


class _FallbackRecorder:
    def __init__(self) -> None:
        self.sections: list[str] = []
        self.sources: list[ArtifactSource] = []
        self.tools_used: list[str] = []
        self.evidence: list[ChatEvidence] = []

    def add(self, tool: str, artifact: ArtifactSource, summary: str, text: str | None) -> None:
        if artifact not in self.sources:
            self.sources.append(artifact)
        if tool not in self.tools_used:
            self.tools_used.append(tool)
        self.evidence.append(ChatEvidence(artifact=artifact, tool=tool, summary=summary))
        if text is not None:
            self.sections.append(text)


def _extract_parts(data: dict[str, Any]) -> list[dict[str, Any]]:
    candidates = data.get("candidates") or []
    if not candidates:
        raise ValueError("Empty Gemini candidates")
    content = candidates[0].get("content") or {}
    return content.get("parts") or []


def _out_of_scope_response(
    mode: Literal["gemini", "fallback"], model: str | None, fallback_reason: str | None
) -> ChatResponse:
    return ChatResponse(
        answer=_format_out_of_scope_answer(),
        mode=mode,
        model=model,
        sources=[],
        tools_used=[],
        evidence=[],
        grounded=False,
        fallback_reason=fallback_reason,
    )


def _unverified_model_response(model: str) -> ChatResponse:
    return ChatResponse(
        answer=(
            "I couldn't verify an answer against the project artifacts. "
            "Please ask about monthly conversion, visitor types, traffic and regions, "
            "model metrics, clusters, or feature importance."
        ),
        mode="gemini",
        model=model,
        sources=[],
        tools_used=[],
        evidence=[],
        grounded=False,
        fallback_reason="unverified_model_output",
    )


def _has_any(text: str, keywords: tuple[str, ...]) -> bool:
    return any(kw in text for kw in keywords)


def _has_model_intent(q: str) -> bool:
    return _has_any(
        q,
        (
            "model",
            "baseline",
            "logistic",
            "lightgbm",
            "lgbm",
            "xgboost",
            "random forest",
            "pr-auc",
            "pr auc",
            "roc",
            "f1",
            "precision",
            "recall",
            "accuracy",
            "threshold",
            "confusion",
            "smote",
            "cross-validation",
            "cv ",
        ),
    )


def _has_cluster_intent(q: str) -> bool:
    return _has_any(
        q,
        (
            "cluster",
            "segment",
            "persona",
            "k-means",
            "kmeans",
            "deep researcher",
            "product explorer",
            "quick bouncer",
            "browsing behavior",
        ),
    )


_K_SELECTION_PHRASE_RE = re.compile(
    r"\b(?:k\s+selection|"
    r"(?:choose|chose|select|selected|optimal|evaluate|evaluated|which|why|value\s+of|choice\s+of)\s+k|"
    r"k\s+(?:chosen|selected))\b(?!-means)"
)
_K_EQ_QUERY_RE = re.compile(r"\bk\s*[=:]\s*\d+\b")


def _has_cluster_selection_intent(q: str) -> bool:
    if _has_any(q, ("silhouette", "inertia", "elbow")):
        return True
    return bool(_K_SELECTION_PHRASE_RE.search(q) or _K_EQ_QUERY_RE.search(q))


def _has_shap_intent(q: str) -> bool:
    return _has_any(
        q,
        (
            "shap",
            "top feature",
            "top predictive",
            "important feature",
            "feature importance",
            "driver",
            "ablation",
            "pagevalues",
            "page values",
            "without pagevalues",
            "most important",
        ),
    )


def _has_overview_intent(q: str) -> bool:
    return _has_any(
        q,
        (
            "dataset",
            "overview",
            "summary",
            "kpi",
            "how many",
            "total",
            "duplicate",
            "imbalance",
            "split",
            "conversion rate",
            "average",
            "project",
            "data",
            "explain",
            "about",
            "shopsense",
            "features",
            "columns",
            "attributes",
            "what may i ask",
            "what can i ask",
        ),
    )


def _has_in_scope_analytics(q: str) -> bool:
    return bool(
        _detect_month_in_text(q)
        or _has_any(q, ("conversion", "convert", "season", "highest", "lowest", "best month", "worst month"))
        or _has_model_intent(q)
        or _has_cluster_intent(q)
        or _has_cluster_selection_intent(q)
        or _has_shap_intent(q)
        or _has_any(q, ("visitor", "returning", "new visitor", "weekend", "weekday", "special day", "traffic", "region"))
    )


def _mentions_scope_limit(text: str) -> bool:
    return _has_any(text, ("does not include", "not include", "no monetary", "only records", "outside the"))


def _is_greeting(text: str) -> bool:
    tokens = set(re.findall(r"[a-z]+", text))
    return bool(tokens & {"hi", "hello", "hey", "help"})


def _detect_month_in_text(text: str) -> str | None:
    tokens = re.findall(r"[a-z]+", text)
    has_context = _has_any(text, MONTH_CONTEXT_WORDS)
    for idx, tok in enumerate(tokens):
        if tok in MONTH_ALIASES:
            prev = tokens[idx - 1] if idx > 0 else ""
            if has_context or prev in {"in", "for", "during", "of"}:
                return MONTH_ALIASES[tok]
    return None


def _is_out_of_scope(text: str) -> bool:
    return bool(_OUT_OF_SCOPE_RE.search(text))


def _format_monthly_answer(data: dict[str, Any]) -> str:
    hi = data["highest_month"]
    lo = data["lowest_month"]
    overall = data["overall_raw_conversion_rate_pct"]
    runner = data["by_month_ranked"][1]
    lines = [
        f"**{hi['group']}** has the highest conversion rate at **{hi['conversion_rate_pct']}%** "
        f"({hi['buyers']:,} buyers out of {hi['sessions']:,} sessions).",
        f"- Compared to the overall raw average of **{overall}%**, {hi['group']} is "
        f"**+{data['delta_vs_overall_pp']} percentage points** higher (**{data['ratio_vs_overall']}x** the dataset rate).",
        f"- Runner-up: **{runner['group']}** at **{runner['conversion_rate_pct']}%** ({runner['buyers']:,}/{runner['sessions']:,}). "
        f"Lowest month: **{lo['group']}** at **{lo['conversion_rate_pct']}%** ({lo['buyers']}/{lo['sessions']}).",
    ]
    sel = data.get("selected_month")
    if sel and sel["group"] not in {hi["group"], lo["group"]}:
        lines.append(
            f"- Selected month **{sel['group']}**: **{sel['conversion_rate_pct']}%** "
            f"({sel['buyers']:,} buyers / {sel['sessions']:,} sessions)."
        )
    return "\n".join(lines)


def _format_model_answer(data: dict[str, Any]) -> str:
    w = data["winner"]
    b = data["baseline"]
    w_oof = w["heldout_at_oof_threshold"]
    b_def = b["heldout_at_default_threshold"]
    g = data["gains_at_oof_vs_baseline"]
    cm = w["confusion_matrix_at_oof"]
    return "\n".join(
        [
            f"Our best model, **{w['name']}** (tuned OOF threshold **{w['oof_threshold']:.6f}**, "
            f"CV PR-AUC **{w['cv_pr_auc']}**), substantially outperforms the **{b['name']}** baseline on the held-out test split:",
            f"- **PR-AUC:** **{w_oof['pr_auc']}** vs **{b_def['pr_auc']}** (+{g['pr_auc']:.4f}).",
            f"- **F1 score:** **{w_oof['f1']}** vs **{b_def['f1']}** (+{g['f1']:.4f}).",
            f"- **ROC-AUC:** **{w_oof['roc_auc']}** vs **{b_def['roc_auc']}** (+{g['roc_auc']:.4f}).",
            f"- **Recall / Precision (winner @ OOF):** recall **{w_oof['recall']}**, precision **{w_oof['precision']}**, "
            f"accuracy **{w_oof['accuracy']}** (TP={cm['tp']}, FP={cm['fp']}, FN={cm['fn']}, TN={cm['tn']}).",
        ]
    )


def _format_cluster_answer(data: dict[str, Any]) -> str:
    clusters = sorted(data["train_clusters"], key=lambda c: float(c["conversion_rate_pct"]), reverse=True)
    top = clusters[0]
    means = top["feature_means"]
    test_match = next((c for c in data["test_clusters"] if c["cluster_id"] == top["cluster_id"]), None)
    test_str = f" (**{test_match['conversion_rate_pct']}%** on test)" if test_match else ""
    others = "; ".join(f"{c['persona']} at {c['conversion_rate_pct']}% ({c['sessions']:,} train sessions)" for c in clusters[1:])
    return "\n".join(
        [
            f"Across the **k = {data['selected_k']}** K-Means segments (silhouette **{data['silhouette_at_selected_k']}**), "
            f"**{top['persona']}** converts the most at **{top['conversion_rate_pct']}%** in training "
            f"({top['buyers']:,}/{top['sessions']:,} sessions){test_str}.",
            f"- **Defining browsing behavior ({top['persona']}):** high depth across **{means['ProductRelated']}** product pages "
            f"(**{means['ProductRelated_Duration']}s** avg), **{means['Administrative']}** admin pages ({means['Administrative_Duration']}s), "
            f"**{means['Informational']}** info pages ({means['Informational_Duration']}s), highest **PageValues ({means['PageValues']})**, "
            f"and low **BounceRates ({means['BounceRates']})** / **ExitRates ({means['ExitRates']})**.",
            f"- **Other segments:** {others}.",
            f"- **Methodological caveat:** {data['retrospective_disclosure']}",
        ]
    )


def _format_cluster_selection_answer(data: dict[str, Any]) -> str:
    curve = sorted(data["selection_curve"], key=lambda row: int(row["k"]))
    selected_k = data["selected_k"]
    selected = next(row for row in curve if int(row["k"]) == selected_k)
    best = max(curve, key=lambda row: float(row["silhouette"]))
    lines = [
        f"The exported K-Means selection curve evaluates **k from {curve[0]['k']} to {curve[-1]['k']}**. "
        f"The selected configuration is **k = {selected_k}**, with silhouette **{selected['silhouette']}** "
        f"and inertia **{selected['inertia']}**.",
        f"Among the evaluated candidates, **k = {best['k']}** has the highest silhouette (**{best['silhouette']}**).",
    ]
    lines.extend(
        f"- **k = {row['k']}:** silhouette **{row['silhouette']}**, inertia **{row['inertia']}**."
        for row in curve
    )
    return "\n".join(lines)


def _format_features_answer(f_data: dict[str, Any], ov_data: dict[str, Any]) -> str:
    top5 = f_data["top_global_shap_features"][:5]
    items = ", ".join(f"**{f['feature']}** ({f['mean_abs_shap']})" for f in top5)
    abl = f_data["pagevalues_ablation"]
    pv = ov_data["pagevalues_split"]
    return "\n".join(
        [
            f"Top 5 global SHAP drivers (mean |SHAP|): {items}.",
            f"- **PageValues split:** sessions with `PageValues > 0` convert at **{pv['positive']['conversion_rate_pct']}%** "
            f"({pv['positive']['buyers']:,}/{pv['positive']['sessions']:,}) vs **{pv['zero']['conversion_rate_pct']}%** "
            f"({pv['zero']['buyers']:,}/{pv['zero']['sessions']:,}) when `PageValues == 0`.",
            f"- **PageValues ablation:** removing `PageValues` drops held-out PR-AUC from **{abl['full_model_at_oof']['pr_auc']}** "
            f"to **{abl['without_pagevalues_at_oof']['pr_auc']}** (**{abl['delta_pr_auc']}**) and F1 from "
            f"**{abl['full_model_at_oof']['f1']}** to **{abl['without_pagevalues_at_oof']['f1']}** (**{abl['delta_f1']}**).",
        ]
    )


def _format_visitor_answer(data: dict[str, Any]) -> str:
    by_vt = {r["group"]: r for r in data["by_visitor_type"]}
    new_v = by_vt["New_Visitor"]
    ret_v = by_vt["Returning_Visitor"]
    oth_v = by_vt["Other"]
    wk = {r["group"]: r for r in data["by_weekend"]}
    return "\n".join(
        [
            f"**New_Visitor** sessions convert at **{new_v['conversion_rate_pct']}%** ({new_v['buyers']:,}/{new_v['sessions']:,}), "
            f"which is **+{data['new_vs_returning_diff_pp']} pp** higher than **Returning_Visitor** sessions at "
            f"**{ret_v['conversion_rate_pct']}%** ({ret_v['buyers']:,}/{ret_v['sessions']:,}), though returning visitors represent most traffic.",
            f"- **Other visitor type:** **{oth_v['conversion_rate_pct']}%** ({oth_v['buyers']}/{oth_v['sessions']}).",
            f"- **Weekend vs weekday:** Weekend sessions convert at **{wk['True']['conversion_rate_pct']}%** vs **{wk['False']['conversion_rate_pct']}%** on weekdays.",
        ]
    )


def _format_traffic_region_answer(data: dict[str, Any]) -> str:
    vol = data["top_traffic_by_sessions"][0]
    rate = data["top_traffic_by_conversion_min50_sessions"][0]
    reg_hi = data["by_region_ranked"][0]
    return "\n".join(
        [
            f"- **Highest-volume traffic type:** TrafficType **{vol['group']}** with **{vol['sessions']:,}** sessions (**{vol['conversion_rate_pct']}%** conversion).",
            f"- **Highest-converting traffic type (>= 50 sessions):** TrafficType **{rate['group']}** at **{rate['conversion_rate_pct']}%** ({rate['buyers']}/{rate['sessions']}).",
            f"- **Top converting region:** Region **{reg_hi['group']}** at **{reg_hi['conversion_rate_pct']}%** ({reg_hi['buyers']}/{reg_hi['sessions']}).",
        ]
    )


def _format_overview_answer(data: dict[str, Any]) -> str:
    k = data["dataset_kpis"]
    s = data["split_sizes"]
    cols = ", ".join(f"`{c}`" for c in data["raw_input_columns"])
    return "\n".join(
        [
            f"The UCI Online Shoppers dataset has **{k['raw_rows']:,}** raw sessions (**{k['exact_duplicates_removed']}** exact duplicates removed → **{k['deduplicated_rows']:,}** deduplicated rows).",
            f"- **Buyers & conversion:** **{k['raw_buyers']:,}** buyers (**{k['raw_conversion_rate_pct']}%** raw conversion / **{k['deduplicated_conversion_rate_pct']}%** deduplicated).",
            f"- **Train/test split:** **{s['train_sessions']:,}** training sessions ({s['train_buyers']:,} buyers) and **{s['test_sessions']:,}** held-out test sessions ({s['test_buyers']:,} buyers).",
            f"- **17 raw input features:** {cols}.",
            f"- **Averages:** PageValues **{k['avg_page_values']}**, BounceRates **{k['avg_bounce_rate']}**, ExitRates **{k['avg_exit_rate']}**, ProductRelated_Duration **{k['avg_product_duration_sec']}s**.",
        ]
    )


def _format_out_of_scope_answer() -> str:
    return "\n".join(
        [
            "That question is outside the ShopSense AI project dataset and exported artifacts.",
            OUT_OF_SCOPE_NOTE,
            "Try asking about monthly conversion rates, LightGBM vs Logistic Regression metrics, K-Means visitor personas, or top SHAP drivers.",
        ]
    )


assistant = AIAssistantService(service)
