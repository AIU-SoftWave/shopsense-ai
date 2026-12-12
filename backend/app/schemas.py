"""Pydantic request/response schemas for the ShopSense AI API (Issue #8).

Bounds mirror ``artifacts/feature_schema.json`` (observed UCI ranges) so invalid
payloads are rejected with a clean HTTP 422 instead of crashing inference.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

MonthName = Literal["Feb", "Mar", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
VisitorTypeName = Literal["Returning_Visitor", "New_Visitor", "Other"]

RAW_INPUT_COLUMNS: tuple[str, ...] = (
    "Administrative",
    "Administrative_Duration",
    "Informational",
    "Informational_Duration",
    "ProductRelated",
    "ProductRelated_Duration",
    "BounceRates",
    "ExitRates",
    "PageValues",
    "SpecialDay",
    "Month",
    "OperatingSystems",
    "Browser",
    "Region",
    "TrafficType",
    "VisitorType",
    "Weekend",
)


class SessionInput(BaseModel):
    """One browsing session (the 17 raw UCI input attributes)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    Administrative: int = Field(ge=0, le=1000)
    Administrative_Duration: float = Field(ge=0, le=1_000_000, allow_inf_nan=False)
    Informational: int = Field(ge=0, le=1000)
    Informational_Duration: float = Field(ge=0, le=1_000_000, allow_inf_nan=False)
    ProductRelated: int = Field(ge=0, le=5000)
    ProductRelated_Duration: float = Field(ge=0, le=1_000_000, allow_inf_nan=False)
    BounceRates: float = Field(ge=0.0, le=0.2, allow_inf_nan=False)
    ExitRates: float = Field(ge=0.0, le=0.2, allow_inf_nan=False)
    PageValues: float = Field(ge=0, le=10_000, allow_inf_nan=False)
    SpecialDay: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    Month: MonthName
    OperatingSystems: int = Field(ge=1, le=8)
    Browser: int = Field(ge=1, le=13)
    Region: int = Field(ge=1, le=9)
    TrafficType: int = Field(ge=1, le=20)
    VisitorType: VisitorTypeName
    Weekend: bool


class ShapDriver(BaseModel):
    feature: str
    shap_value: float
    direction: Literal["increases_purchase", "decreases_purchase"]


class PredictionResponse(BaseModel):
    purchase_probability: float
    will_purchase: bool = Field(
        description="Whether the session is predicted to convert (True = purchase) at the tuned decision threshold."
    )
    threshold: float
    risk_band: Literal["Low", "Medium", "High"]
    cluster_id: int
    persona_name: str
    top_shap_drivers: list[ShapDriver]


class WhatIfRequest(BaseModel):
    """Baseline and modified complete sessions for the What-If simulator."""

    model_config = ConfigDict(extra="forbid")

    baseline: SessionInput
    modified: SessionInput


class WhatIfPredictionResponse(PredictionResponse):
    """One side of a What-If comparison, with explicit class probabilities."""

    class_probabilities: dict[str, float] = Field(
        description='Class probabilities as {"purchase": p, "no_purchase": 1 - p} (0-1 scale).'
    )
    predicted_class: int = Field(
        description="1 when will_purchase is true at the tuned threshold, otherwise 0."
    )


class ShapShift(BaseModel):
    """Change in one feature's SHAP value between baseline and modified.

    Reported features are the union of both sides' top-5 drivers; values are
    the exact TreeExplainer SHAP values from the full vectors, on both sides,
    even when a feature is outside one side's top 5. (Fields remain nullable
    for contract compatibility, but the service always populates them.)
    """

    feature: str
    baseline_shap_value: float | None
    modified_shap_value: float | None
    delta: float | None = Field(
        description="modified_shap_value - baseline_shap_value (exact SHAP values)."
    )
    baseline_direction: Literal["increases_purchase", "decreases_purchase"] | None
    modified_direction: Literal["increases_purchase", "decreases_purchase"] | None


class ChangedFeature(BaseModel):
    feature: str
    baseline: Any
    modified: Any


class WhatIfResponse(BaseModel):
    baseline: WhatIfPredictionResponse
    modified: WhatIfPredictionResponse
    probability_delta: float = Field(
        description=(
            "modified purchase_probability minus baseline purchase_probability, "
            "on the 0-1 probability scale (positive = modified higher). "
            "Multiply by 100 for percentage points."
        )
    )
    prediction_changed: bool = Field(description="True when will_purchase flips between sides.")
    cluster_changed: bool
    persona_changed: bool
    changed_features: list[ChangedFeature]
    shap_shifts: list[ShapShift]


class BatchRowResult(BaseModel):
    row: int = Field(description="1-based data row number in the uploaded CSV.")
    purchase_probability: float
    will_purchase: bool
    risk_band: Literal["Low", "Medium", "High"]
    cluster_id: int
    persona_name: str


class RowError(BaseModel):
    row: int
    errors: list[str]


class BatchSummary(BaseModel):
    rows_received: int
    rows_scored: int
    rows_rejected: int
    predicted_buyers: int
    predicted_conversion_rate_pct: float
    mean_purchase_probability: float
    risk_band_counts: dict[str, int]
    persona_counts: dict[str, int]
    threshold: float


class BatchResponse(BaseModel):
    summary: BatchSummary
    rows: list[BatchRowResult]
    rejected_rows: list[RowError]


ArtifactSource = Literal["eda_summary.json", "metrics.json", "cluster_profiles.json"]


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)


class ChatEvidence(BaseModel):
    artifact: ArtifactSource
    tool: str
    summary: str


class ChatResponse(BaseModel):
    answer: str
    mode: Literal["gemini", "fallback"]
    model: str | None = None
    sources: list[ArtifactSource]
    tools_used: list[str]
    evidence: list[ChatEvidence]
    grounded: bool
    fallback_reason: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    artifacts_loaded: bool
    models_loaded: bool
    missing_artifacts: list[str]
    detail: str | None = None
    assistant_mode: Literal["gemini", "fallback"] = "fallback"


JsonDict = dict[str, Any]
