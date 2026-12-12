export type RiskBand = "Low" | "Medium" | "High";

export type MonthName =
  | "Feb"
  | "Mar"
  | "May"
  | "June"
  | "Jul"
  | "Aug"
  | "Sep"
  | "Oct"
  | "Nov"
  | "Dec";

export type VisitorTypeName = "Returning_Visitor" | "New_Visitor" | "Other";

export interface HealthResponse {
  status: "ok" | "degraded";
  artifacts_loaded: boolean;
  models_loaded: boolean;
  missing_artifacts: string[];
  detail: string | null;
  assistant_mode?: "gemini" | "fallback";
}

export interface GroupStat {
  group: string;
  sessions: number;
  buyers: number;
  conversion_rate_pct: number;
}

export interface PageValuesSplitEntry {
  sessions: number;
  buyers: number;
  conversion_rate_pct: number;
}

export interface MonthVisitorTypeStat {
  month: MonthName;
  visitor_type: VisitorTypeName;
  sessions: number;
  buyers: number;
  conversion_rate_pct: number | null;
}

export interface DatasetKpis {
  raw_rows: number;
  deduplicated_rows: number;
  exact_duplicates_removed: number;
  raw_buyers: number;
  raw_conversion_rate_pct: number;
  deduplicated_conversion_rate_pct: number;
  avg_page_values: number;
  avg_bounce_rate: number;
  avg_exit_rate: number;
  avg_product_duration_sec: number;
}

export interface EdaSummary {
  dataset_kpis: DatasetKpis;
  pagevalues_split: Record<string, PageValuesSplitEntry>;
  by_month: GroupStat[];
  by_visitor_type: GroupStat[];
  by_weekend: GroupStat[];
  by_special_day: GroupStat[];
  by_traffic_type: GroupStat[];
  by_region: GroupStat[];
  month_x_visitor_type: MonthVisitorTypeStat[];
}

export interface HeldoutMetrics {
  threshold: number;
  pr_auc: number;
  roc_auc: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
}

export interface WinnerMetrics {
  name: string;
  best_params: Record<string, number>;
  cv_pr_auc: number;
  oof_threshold: number;
  heldout_at_oof_threshold: HeldoutMetrics;
  heldout_at_default_threshold: HeldoutMetrics;
  confusion_matrix_at_oof: { tn: number; fp: number; fn: number; tp: number };
}

export interface BaselineMetrics {
  name: string;
  heldout_at_default_threshold: HeldoutMetrics;
}

export interface PageValuesAblation {
  full_model_at_oof: HeldoutMetrics;
  without_pagevalues_at_oof: HeldoutMetrics;
  delta_pr_auc: number;
  delta_roc_auc: number;
  delta_f1: number;
}

export interface CvRow {
  model: string;
  strategy: string;
  cv_pr_auc_mean: number;
  cv_pr_auc_std: number;
  cv_roc_auc_mean: number;
  cv_f1_mean: number;
}

export interface TopGlobalShap {
  feature: string;
  mean_abs_shap: number;
}

export interface MetricsResponse {
  environment: Record<string, string>;
  winner: WinnerMetrics;
  baseline: BaselineMetrics;
  pagevalues_ablation: PageValuesAblation;
  cv_comparison: CvRow[];
  top_global_shap_features: TopGlobalShap[];
  split_sizes: Record<string, number>;
}

export interface NumericFeatureSchema {
  dtype: "int" | "float";
  min: number;
  p5: number;
  median: number;
  p95: number;
  max: number;
  default: number;
}

export interface CategoricalFeatureSchema {
  dtype: "str" | "int" | "bool";
  allowed_values: Array<string | number | boolean>;
  default: string | number | boolean;
}

export interface FeatureSchema {
  raw_input_columns: string[];
  numeric_features: Record<string, NumericFeatureSchema>;
  categorical_features: Record<string, CategoricalFeatureSchema>;
  what_if_presets: WhatIfPreset[];
}

export interface SessionInput {
  Administrative: number;
  Administrative_Duration: number;
  Informational: number;
  Informational_Duration: number;
  ProductRelated: number;
  ProductRelated_Duration: number;
  BounceRates: number;
  ExitRates: number;
  PageValues: number;
  SpecialDay: number;
  Month: MonthName;
  OperatingSystems: number;
  Browser: number;
  Region: number;
  TrafficType: number;
  VisitorType: VisitorTypeName;
  Weekend: boolean;
}

export interface WhatIfPreset {
  id: string;
  name: string;
  description: string;
  baseline: SessionInput;
  modified: SessionInput;
}

export interface OverviewResponse {
  eda_summary: EdaSummary;
  metrics: MetricsResponse;
  feature_schema: FeatureSchema;
}

export interface ShapDriver {
  feature: string;
  shap_value: number;
  direction: "increases_purchase" | "decreases_purchase";
}

export interface PredictionResponse {
  purchase_probability: number;
  will_purchase: boolean;
  threshold: number;
  risk_band: RiskBand;
  cluster_id: number;
  persona_name: string;
  top_shap_drivers: ShapDriver[];
}

export interface PcaPoint {
  pc1: number;
  pc2: number;
  cluster_id: number;
  persona: string;
  revenue: number;
}

export interface PcaInfo {
  explained_variance_ratio: number[];
  sample_points: PcaPoint[];
}

export interface ClusterProfile {
  cluster_id: number;
  persona: string;
  sessions: number;
  buyers: number;
  conversion_rate_pct: number;
  feature_means: Record<string, number>;
  standardized_centers: Record<string, number>;
}

export interface SelectionCurvePoint {
  k: number;
  inertia: number;
  silhouette: number;
}

export interface SegmentsResponse {
  selected_k: number;
  behavioral_features: string[];
  retrospective_disclosure: string;
  selection_curve: SelectionCurvePoint[];
  train_clusters: ClusterProfile[];
  test_clusters: ClusterProfile[];
  pca: PcaInfo;
}

export interface BatchRowResult {
  row: number;
  purchase_probability: number;
  will_purchase: boolean;
  risk_band: RiskBand;
  cluster_id: number;
  persona_name: string;
}

export interface RowError {
  row: number;
  errors: string[];
}

export interface BatchSummary {
  rows_received: number;
  rows_scored: number;
  rows_rejected: number;
  predicted_buyers: number;
  predicted_conversion_rate_pct: number;
  mean_purchase_probability: number;
  risk_band_counts: Record<string, number>;
  persona_counts: Record<string, number>;
  threshold: number;
}

export interface BatchResponse {
  summary: BatchSummary;
  rows: BatchRowResult[];
  rejected_rows: RowError[];
}

export interface WhatIfRequest {
  baseline: SessionInput;
  modified: SessionInput;
}

export interface WhatIfPredictionResponse extends PredictionResponse {
  class_probabilities: Record<string, number>;
  predicted_class: number;
}

export interface ShapShift {
  feature: string;
  baseline_shap_value: number | null;
  modified_shap_value: number | null;
  delta: number | null;
  baseline_direction: ShapDriver["direction"] | null;
  modified_direction: ShapDriver["direction"] | null;
}

export type FeatureValue = string | number | boolean;

export interface ChangedFeature {
  feature: string;
  baseline: FeatureValue;
  modified: FeatureValue;
}

export interface WhatIfResponse {
  baseline: WhatIfPredictionResponse;
  modified: WhatIfPredictionResponse;
  /** Modified minus baseline purchase probability (0-1 scale); x100 = percentage points. */
  probability_delta: number;
  prediction_changed: boolean;
  cluster_changed: boolean;
  persona_changed: boolean;
  changed_features: ChangedFeature[];
  shap_shifts: ShapShift[];
}

export interface ValidationIssue {
  loc: string[];
  msg: string;
  type: string;
}

export type ArtifactSource = "eda_summary.json" | "metrics.json" | "cluster_profiles.json";

export type ChatRole = "user" | "assistant";

export interface ChatMessagePayload {
  role: ChatRole;
  content: string;
}

export interface ChatRequest {
  message: string;
  history: ChatMessagePayload[];
}

export interface ChatEvidence {
  artifact: ArtifactSource;
  tool: string;
  summary: string;
}

export interface ChatResponse {
  answer: string;
  mode: "gemini" | "fallback";
  model: string | null;
  sources: ArtifactSource[];
  tools_used: string[];
  evidence: ChatEvidence[];
  grounded: boolean;
  fallback_reason: string | null;
}
