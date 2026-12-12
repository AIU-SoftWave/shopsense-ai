"""Tool-grounded Smart Data Mining Assistant (Issue #10 — Bonus Task 1).

Grounds every natural-language answer in the exported JSON artifacts via
shared Python query tools. Uses the Gemini REST API (function calling) when
``GEMINI_API_KEY`` is configured and falls back cleanly to a deterministic
artifact-backed router when no key is set or the API is unavailable.
"""

from __future__ import annotations

import http.client
import json
import os
import re
from typing import Any, Callable, Literal

from app.schemas import ArtifactSource, ChatEvidence, ChatMessage, ChatResponse
from app.services.ml_service import MLService, service

GEMINI_HOST = "generativelanguage.googleapis.com"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_TIMEOUT_SEC = 20
MAX_TOOL_ROUNDS = 3
_MODEL_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")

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

SYSTEM_INSTRUCTION = (
    "You are ShopSense AI, a grounded Data Mining assistant for the UCI Online Shoppers "
    "Purchasing Intention project (12,330 sessions, 17 behavioral/session features, binary Revenue).\n"
    "Rules you must strictly follow:\n"
    "1. Always call the provided data tools before stating any statistic or number.\n"
    "2. Cite ONLY exact numbers returned by the tool outputs; never invent, estimate, or extrapolate.\n"
    "3. Whenever discussing K-Means cluster conversion rates, include the retrospective caveat that "
    "PageValues is a clustering input so conversion differences are partly definitional.\n"
    "4. If the user greets you or asks what this project/dataset is, call get_dataset_overview, give a concise friendly overview of ShopSense AI and the UCI dataset, and suggest 3 analytical questions they can ask.\n"
    "5. If the user asks about anything outside the UCI dataset (such as USD/dollar order values, "
    "product names/SKUs, customer demographics, or unrelated general trivia), explicitly state that "
    "the project dataset does not contain that information and do not guess."
)

TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "name": "get_dataset_overview",
        "description": "Get overall UCI dataset KPIs, PageValues zero vs positive split, and train/test split sizes.",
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
        data = {
            "dataset_kpis": kpis,
            "pagevalues_split": pv_split,
            "split_sizes": splits,
        }
        summary = (
            f"Raw={kpis['raw_rows']} ({kpis['raw_buyers']} buyers, {kpis['raw_conversion_rate_pct']}%), "
            f"Dedup={kpis['deduplicated_rows']} ({kpis['deduplicated_conversion_rate_pct']}%), "
            f"Train/Test={splits['train_sessions']}/{splits['test_sessions']}"
        )
        return data, "eda_summary.json", summary

    def get_monthly_conversion(self, month: str | None = None) -> tuple[dict[str, Any], ArtifactSource, str]:
        ov = self._ml.overview()
        eda = ov["eda_summary"]
        overall = float(eda["dataset_kpis"]["raw_conversion_rate_pct"])
        ranked = sorted(eda["by_month"], key=lambda r: float(r["conversion_rate_pct"]), reverse=True)
        highest = ranked[0]
        lowest = ranked[-1]
        data: dict[str, Any] = {
            "by_month_ranked": ranked,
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
        return data, "eda_summary.json", summary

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
        return data, "eda_summary.json", summary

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
        return data, "eda_summary.json", summary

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
            "pagevalues_ablation": metrics["pagevalues_ablation"],
        }
        summary = (
            f"Winner={winner['name']} PR-AUC={w_oof['pr_auc']}, F1={w_oof['f1']}, ROC-AUC={w_oof['roc_auc']} "
            f"vs Baseline PR-AUC={b_def['pr_auc']}, F1={b_def['f1']}"
        )
        return data, "metrics.json", summary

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
            "silhouette_at_selected_k": sil,
            "selection_curve": seg["selection_curve"],
            "train_clusters": train_clusters,
            "test_clusters": test_clusters,
            "highest_converting_train_cluster": highest_train["persona"],
            "retrospective_disclosure": seg["retrospective_disclosure"],
        }
        summary = (
            f"k={selected_k} (silhouette={sil}), Top={highest_train['persona']} "
            f"({highest_train['conversion_rate_pct']}% train)"
        )
        return data, "cluster_profiles.json", summary

    def get_top_features(self, top_n: int = 10) -> tuple[dict[str, Any], ArtifactSource, str]:
        n = _clamp_int(top_n, default=10, low=1, high=15)
        metrics = self._ml.overview()["metrics"]
        features = metrics["top_global_shap_features"][:n]
        ablation = metrics["pagevalues_ablation"]
        data = {
            "top_global_shap_features": features,
            "pagevalues_ablation": ablation,
        }
        top1 = features[0]
        summary = (
            f"Top SHAP={top1['feature']} ({top1['mean_abs_shap']}), "
            f"Ablation delta PR-AUC={ablation['delta_pr_auc']}, F1={ablation['delta_f1']}"
        )
        return data, "metrics.json", summary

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
            except (http.client.HTTPException, OSError, TimeoutError, ValueError, KeyError, TypeError, json.JSONDecodeError):
                return self._answer_fallback(message, fallback_reason="gemini_unavailable")
        return self._answer_fallback(message, fallback_reason=None)

    # ---- Gemini REST function calling ------------------------------------
    def _post_gemini(self, model: str, api_key: str, payload: dict[str, Any]) -> dict[str, Any]:
        conn = http.client.HTTPSConnection(GEMINI_HOST, timeout=GEMINI_TIMEOUT_SEC)
        try:
            body = json.dumps(payload).encode("utf-8")
            headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
            conn.request("POST", f"/v1beta/models/{model}:generateContent", body=body, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8", errors="replace")
            if resp.status >= 400:
                raise http.client.HTTPException(f"Gemini HTTP {resp.status}")
            return json.loads(raw)
        finally:
            conn.close()

    def _call_gemini_grounded(self, message: str, history: list[ChatMessage], api_key: str) -> ChatResponse:
        model = self._gemini_model()
        contents: list[dict[str, Any]] = [
            {"role": "model" if item.role == "assistant" else "user", "parts": [{"text": item.content}]}
            for item in history[-10:]
        ]
        contents.append({"role": "user", "parts": [{"text": message}]})

        sources: list[ArtifactSource] = []
        tools_used: list[str] = []
        evidence: list[ChatEvidence] = []

        for _ in range(MAX_TOOL_ROUNDS):
            payload = {
                "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
                "contents": contents,
                "tools": [{"functionDeclarations": TOOL_DECLARATIONS}],
                "generationConfig": {"temperature": 0.1},
            }
            data = self._post_gemini(model, api_key, payload)
            candidates = data.get("candidates") or []
            if not candidates:
                raise ValueError("Empty Gemini candidates")
            content = candidates[0].get("content") or {}
            parts = content.get("parts") or []
            calls = [p["functionCall"] for p in parts if "functionCall" in p]
            if not calls:
                text = "\n".join(p["text"] for p in parts if isinstance(p.get("text"), str)).strip()
                if not text:
                    raise ValueError("Empty Gemini text")
                return ChatResponse(
                    answer=text,
                    mode="gemini",
                    model=model,
                    sources=sources,
                    tools_used=tools_used,
                    evidence=evidence,
                    grounded=bool(tools_used),
                    fallback_reason=None,
                )

            contents.append({"role": "model", "parts": parts})
            response_parts = self._run_gemini_calls(calls, sources, tools_used, evidence)
            contents.append({"role": "user", "parts": response_parts})

        raise ValueError("Exceeded max Gemini tool rounds")

    def _run_gemini_calls(
        self,
        calls: list[dict[str, Any]],
        sources: list[ArtifactSource],
        tools_used: list[str],
        evidence: list[ChatEvidence],
    ) -> list[dict[str, Any]]:
        response_parts: list[dict[str, Any]] = []
        for call in calls:
            name = str(call.get("name", ""))
            args = call.get("args") if isinstance(call.get("args"), dict) else {}
            result, artifact, summary = self._execute_tool(name, args)
            if artifact not in sources:
                sources.append(artifact)
            if name not in tools_used:
                tools_used.append(name)
            evidence.append(ChatEvidence(artifact=artifact, tool=name, summary=summary))
            fr: dict[str, Any] = {"name": name, "response": {"result": result}}
            if call.get("id"):
                fr["id"] = call["id"]
            response_parts.append({"functionResponse": fr})
        return response_parts

    # ---- deterministic fallback router -----------------------------------
    def _answer_fallback(self, message: str, fallback_reason: str | None) -> ChatResponse:
        q = message.lower()
        sections: list[str] = []
        sources: list[ArtifactSource] = []
        tools_used: list[str] = []
        evidence: list[ChatEvidence] = []

        def record(tool: str, artifact: ArtifactSource, summary: str, text: str) -> None:
            if artifact not in sources:
                sources.append(artifact)
            if tool not in tools_used:
                tools_used.append(tool)
            evidence.append(ChatEvidence(artifact=artifact, tool=tool, summary=summary))
            sections.append(text)

        matched_month = _detect_month_in_text(q)
        has_domain_intent = False

        if matched_month or _has_any(q, ("month", "season", "highest conversion", "lowest conversion", "best month", "worst month")):
            has_domain_intent = True
            m_data, m_art, m_sum = self.get_monthly_conversion(matched_month)
            ov_data, ov_art, ov_sum = self.get_dataset_overview()
            record("get_monthly_conversion", m_art, m_sum, _format_monthly_answer(m_data))
            if ov_art not in sources:
                sources.append(ov_art)
            tools_used.append("get_dataset_overview")
            evidence.append(ChatEvidence(artifact=ov_art, tool="get_dataset_overview", summary=ov_sum))

        if _has_any(
            q,
            ("model", "baseline", "logistic", "lightgbm", "lgbm", "xgboost", "random forest", "pr-auc", "pr auc", "roc", "f1", "precision", "recall", "accuracy", "threshold", "confusion", "smote", "cross-validation", "cv "),
        ):
            has_domain_intent = True
            data, art, sum_txt = self.get_model_comparison()
            record("get_model_comparison", art, sum_txt, _format_model_answer(data))

        if _has_any(
            q,
            ("cluster", "segment", "persona", "k-means", "kmeans", "silhouette", "deep researcher", "product explorer", "quick bouncer", "browsing behavior"),
        ):
            has_domain_intent = True
            data, art, sum_txt = self.get_cluster_summary()
            record("get_cluster_summary", art, sum_txt, _format_cluster_answer(data))

        if _has_any(
            q,
            ("shap", "feature", "driver", "important", "importance", "ablation", "pagevalues", "page values", "without pagevalues"),
        ):
            has_domain_intent = True
            f_data, f_art, f_sum = self.get_top_features()
            ov_data, ov_art, ov_sum = self.get_dataset_overview()
            record("get_top_features", f_art, f_sum, _format_features_answer(f_data, ov_data))
            if ov_art not in sources:
                sources.append(ov_art)
            if "get_dataset_overview" not in tools_used:
                tools_used.append("get_dataset_overview")
                evidence.append(ChatEvidence(artifact=ov_art, tool="get_dataset_overview", summary=ov_sum))

        if _has_any(q, ("visitor", "returning", "new visitor", "weekend", "weekday", "special day", "holiday")):
            has_domain_intent = True
            data, art, sum_txt = self.get_visitor_type_stats()
            record("get_visitor_type_stats", art, sum_txt, _format_visitor_answer(data))

        if _has_any(q, ("traffic", "region", "channel")):
            has_domain_intent = True
            data, art, sum_txt = self.get_traffic_and_region_stats()
            record("get_traffic_and_region_stats", art, sum_txt, _format_traffic_region_answer(data))

        if not has_domain_intent and not _is_out_of_scope(q) and _has_any(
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
            ),
        ):
            has_domain_intent = True
            data, art, sum_txt = self.get_dataset_overview()
            record("get_dataset_overview", art, sum_txt, _format_overview_answer(data))

        if not has_domain_intent and not _is_out_of_scope(q) and _is_greeting(q):
            has_domain_intent = True
            data, art, sum_txt = self.get_dataset_overview()
            record(
                "get_dataset_overview",
                art,
                sum_txt,
                "Hi! I'm **ShopSense AI**, grounded in the UCI Online Shoppers dataset, LightGBM model metrics, and K-Means personas.\n\n"
                + _format_overview_answer(data),
            )

        if not has_domain_intent:
            return ChatResponse(
                answer=_format_out_of_scope_answer(),
                mode="fallback",
                model=None,
                sources=[],
                tools_used=[],
                evidence=[],
                grounded=False,
                fallback_reason=fallback_reason,
            )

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


def _has_any(text: str, keywords: tuple[str, ...]) -> bool:
    return any(kw in text for kw in keywords)


def _is_greeting(text: str) -> bool:
    tokens = set(re.findall(r"[a-z]+", text))
    return bool(tokens & {"hi", "hello", "hey", "help"})


def _detect_month_in_text(text: str) -> str | None:
    tokens = re.findall(r"[a-z]+", text)
    for tok in tokens:
        if tok in MONTH_ALIASES:
            return MONTH_ALIASES[tok]
    return None


def _is_out_of_scope(text: str) -> bool:
    return _has_any(
        text,
        (
            "usd",
            "dollar",
            "currency",
            "price",
            "order value",
            "average order",
            "age",
            "gender",
            "demographic",
            "sku",
            "product name",
            "weather",
            "bitcoin",
            "stock",
            "recipe",
        ),
    )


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
    return "\n".join(
        [
            f"The UCI Online Shoppers dataset has **{k['raw_rows']:,}** raw sessions (**{k['exact_duplicates_removed']}** exact duplicates removed → **{k['deduplicated_rows']:,}** deduplicated rows).",
            f"- **Buyers & conversion:** **{k['raw_buyers']:,}** buyers (**{k['raw_conversion_rate_pct']}%** raw conversion / **{k['deduplicated_conversion_rate_pct']}%** deduplicated).",
            f"- **Train/test split:** **{s['train_sessions']:,}** training sessions ({s['train_buyers']:,} buyers) and **{s['test_sessions']:,}** held-out test sessions ({s['test_buyers']:,} buyers).",
            f"- **Averages:** PageValues **{k['avg_page_values']}**, BounceRates **{k['avg_bounce_rate']}**, ExitRates **{k['avg_exit_rate']}**, ProductRelated_Duration **{k['avg_product_duration_sec']}s**.",
        ]
    )


def _format_out_of_scope_answer() -> str:
    return "\n".join(
        [
            "That question is outside the ShopSense AI project dataset and exported artifacts.",
            "The UCI Online Shoppers dataset only records **17 session behavioral and context attributes** plus a binary **Revenue (`True` / `False`)** label — it does **not** include monetary order amounts (USD), product names/SKUs, or customer demographics.",
            "Try asking about monthly conversion rates, LightGBM vs Logistic Regression metrics, K-Means visitor personas, or top SHAP drivers.",
        ]
    )


assistant = AIAssistantService(service)
