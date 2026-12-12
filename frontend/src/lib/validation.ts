import type { FeatureSchema, NumericFeatureSchema } from "./types";

export interface NumericLimit {
  min: number;
  max: number;
}

export const BACKEND_NUMERIC_LIMITS: Record<string, NumericLimit> = {
  Administrative: { min: 0, max: 1000 },
  Administrative_Duration: { min: 0, max: 1_000_000 },
  Informational: { min: 0, max: 1000 },
  Informational_Duration: { min: 0, max: 1_000_000 },
  ProductRelated: { min: 0, max: 5000 },
  ProductRelated_Duration: { min: 0, max: 1_000_000 },
  BounceRates: { min: 0, max: 0.2 },
  ExitRates: { min: 0, max: 0.2 },
  PageValues: { min: 0, max: 10_000 },
  SpecialDay: { min: 0, max: 1 },
  OperatingSystems: { min: 1, max: 8 },
  Browser: { min: 1, max: 13 },
  Region: { min: 1, max: 9 },
  TrafficType: { min: 1, max: 20 },
};

export function numericLimitsFor(
  column: string,
  numeric: NumericFeatureSchema,
): NumericLimit {
  return BACKEND_NUMERIC_LIMITS[column] ?? { min: numeric.min, max: numeric.max };
}

export function formatLimit(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString("en-US") : String(value);
}

export function guidanceHint(column: string, schema: FeatureSchema): string | undefined {
  const numeric = schema.numeric_features[column];
  if (!numeric) {
    return undefined;
  }
  const limits = numericLimitsFor(column, numeric);
  if (limits.min === numeric.min && limits.max === numeric.max) {
    return undefined;
  }
  return `Accepted range ${formatLimit(limits.min)}–${formatLimit(
    limits.max,
  )}; typical dataset range ${formatLimit(numeric.min)}–${formatLimit(numeric.max)}.`;
}
