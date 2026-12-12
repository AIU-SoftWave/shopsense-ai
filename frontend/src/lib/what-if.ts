import type { FormValues } from "./predictor";
import type { FeatureSchema, FeatureValue, SessionInput, ValidationIssue, WhatIfPreset } from "./types";
import { numericLimitsFor } from "./validation";

/** Numeric fields exposed as sliders in the What-If UI (backend-validated ranges). */
export const SLIDER_FIELDS = [
  "PageValues",
  "BounceRates",
  "ExitRates",
  "ProductRelated_Duration",
  "ProductRelated",
] as const;

export interface SliderConfig {
  min: number;
  max: number;
  step: number;
  unit?: string;
}

/** Demo-friendly slider ranges, all inside the backend SessionInput bounds. */
export const SLIDER_CONFIG: Record<(typeof SLIDER_FIELDS)[number], SliderConfig> = {
  PageValues: { min: 0, max: 100, step: 0.5 },
  BounceRates: { min: 0, max: 0.2, step: 0.005 },
  ExitRates: { min: 0, max: 0.2, step: 0.005 },
  ProductRelated_Duration: { min: 0, max: 5000, step: 10, unit: "s" },
  ProductRelated: { min: 0, max: 200, step: 1 },
};

/**
 * Exact preset patches required by Issue #9 / the Bonus PDF. Applied on top
 * of each preset's baseline session; nothing else changes. (The artifact's
 * high-value preset also moves ProductRelated — the UI intentionally applies
 * only the two changes specified for that scenario.)
 */
export const PRESET_PATCHES: Record<string, Partial<SessionInput>> = {
  bounce_reduction: { BounceRates: 0.01, ExitRates: 0.02 },
  high_value_discovery: { PageValues: 25, ProductRelated_Duration: 1500 },
  peak_season_returning: { VisitorType: "Returning_Visitor", Month: "Nov", Weekend: true },
};

export const PRESET_LABELS: Record<string, { title: string; description: string }> = {
  bounce_reduction: {
    title: "Scenario 1 — Bounce Reduction",
    description: "BounceRates 0.15 → 0.01 and ExitRates 0.18 → 0.02 on the baseline session.",
  },
  high_value_discovery: {
    title: "Scenario 2 — High-Value Product Discovery",
    description: "PageValues 0 → 25 and ProductRelated_Duration 120s → 1500s on the baseline session.",
  },
  peak_season_returning: {
    title: "Scenario 3 — Peak-Season Returning Visitor",
    description: "New_Visitor in Mar → Returning_Visitor in Nov, on a weekend.",
  },
};

/** Apply the exact Issue #9 patch for a preset id to its baseline session.
 * Unknown preset ids keep their original modified session untouched. */
export function buildPreset(preset: WhatIfPreset): WhatIfPreset {
  const patch = PRESET_PATCHES[preset.id];
  return {
    ...preset,
    name: PRESET_LABELS[preset.id]?.title ?? preset.name,
    description: PRESET_LABELS[preset.id]?.description ?? preset.description,
    modified: patch ? { ...preset.baseline, ...patch } : preset.modified,
  };
}

/** Fields rendered as controls in the What-If UI (all other fields are preserved). */
export const CONTROL_FIELDS: readonly string[] = [
  ...SLIDER_FIELDS,
  "Month",
  "VisitorType",
  "Weekend",
];

export interface ValidationMapping {
  readonly mapped: Record<string, string>;
  readonly extras: readonly string[];
}

/** Map backend 422 issues onto visible controls; never drop an issue. */
export function mapWhatIfValidationIssues(
  issues: readonly ValidationIssue[],
  visibleFields: readonly string[],
): ValidationMapping {
  const visible = new Set(visibleFields);
  const mapped: Record<string, string> = {};
  const extras: string[] = [];
  for (const issue of issues) {
    const key = issue.loc.at(-1) ?? "";
    if (key && visible.has(key)) {
      mapped[key] = issue.msg;
    } else if (key) {
      extras.push(`${key}: ${issue.msg}`);
    } else {
      extras.push(issue.msg);
    }
  }
  return { mapped, extras };
}

export interface NumberInputConfig {
  min: number;
  max: number;
  step: number | "any";
}

/** Number-input bounds from the backend schema (not the narrower slider range). */
export function numberInputConfig(
  schema: FeatureSchema,
  field: string,
): NumberInputConfig | null {
  const numeric = schema.numeric_features[field];
  if (!numeric) {
    return null;
  }
  const limits = numericLimitsFor(field, numeric);
  return {
    min: limits.min,
    max: limits.max,
    step: numeric.dtype === "int" ? 1 : "any",
  };
}

export type DeltaTone = "success" | "danger" | "neutral";

export function deltaBadgeTone(delta: number): DeltaTone {
  if (delta > 0) {
    return "success";
  }
  if (delta < 0) {
    return "danger";
  }
  return "neutral";
}

export function sessionToFormValues(session: SessionInput): FormValues {
  const values: FormValues = {};
  for (const [column, value] of Object.entries(session)) {
    values[column] = typeof value === "boolean" ? value : String(value);
  }
  return values;
}

export interface SessionChange {
  feature: string;
  baseline: FeatureValue;
  modified: FeatureValue;
}

/** Input-side diff only (not a prediction); order follows the schema columns. */
export function diffSessions(
  baseline: SessionInput,
  modified: SessionInput,
  columns: readonly string[],
): SessionChange[] {
  const changes: SessionChange[] = [];
  for (const column of columns) {
    const key = column as keyof SessionInput;
    if (baseline[key] !== modified[key]) {
      changes.push({ feature: column, baseline: baseline[key], modified: modified[key] });
    }
  }
  return changes;
}

export interface WhatIfRunInputs {
  readonly baseline: SessionInput;
  readonly modified: SessionInput;
}

/** True when current inputs no longer match the inputs of the last successful run. */
export function isWhatIfStale(
  lastRun: WhatIfRunInputs | null,
  baseline: SessionInput,
  modified: SessionInput | null,
  columns: readonly string[],
): boolean {
  if (!lastRun) {
    return false;
  }
  if (!modified) {
    return true;
  }
  return (
    diffSessions(lastRun.baseline, baseline, columns).length > 0 ||
    diffSessions(lastRun.modified, modified, columns).length > 0
  );
}

/** probability_delta is on the 0-1 scale; render it in percentage points. */
export function formatProbabilityDelta(delta: number): string {
  const pp = delta * 100;
  const sign = pp > 0 ? "+" : "";
  return `${sign}${pp.toFixed(1)} pp`;
}

export function formatInputValue(value: FeatureValue): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value).replace(/_/g, " ");
}
