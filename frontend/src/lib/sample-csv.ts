import { toCsv } from "./download";
import type { FeatureSchema } from "./types";

type CsvValue = string | number | boolean;
type SampleRow = Record<string, CsvValue>;

function defaultValueFor(schema: FeatureSchema, column: string): CsvValue | undefined {
  const numeric = schema.numeric_features[column];
  if (numeric) {
    return numeric.default;
  }
  const categorical = schema.categorical_features[column];
  if (categorical?.dtype) {
    return categorical.default;
  }
  return undefined;
}

function applyCategorical(
  row: SampleRow,
  schema: FeatureSchema,
  column: string,
  value: CsvValue,
): void {
  const categorical = schema.categorical_features[column];
  if (categorical && categorical.allowed_values.includes(value)) {
    row[column] = value;
  }
}

function applyNumeric(
  row: SampleRow,
  schema: FeatureSchema,
  column: string,
  value: number,
): void {
  const numeric = schema.numeric_features[column];
  if (!numeric) {
    return;
  }
  row[column] = Math.min(Math.max(value, numeric.min), numeric.max);
}

export function buildSampleRows(schema: FeatureSchema): SampleRow[] {
  const base: SampleRow = {};
  for (const column of schema.raw_input_columns) {
    const value = defaultValueFor(schema, column);
    if (value !== undefined) {
      base[column] = value;
    }
  }

  const engaged: SampleRow = { ...base };
  applyCategorical(engaged, schema, "Month", "Nov");
  applyCategorical(engaged, schema, "VisitorType", "New_Visitor");
  applyCategorical(engaged, schema, "Weekend", true);
  applyNumeric(engaged, schema, "PageValues", 25);
  applyNumeric(engaged, schema, "ProductRelated_Duration", 1500);

  const bounce: SampleRow = { ...base };
  applyCategorical(bounce, schema, "VisitorType", "Returning_Visitor");
  applyNumeric(bounce, schema, "BounceRates", 0.15);
  applyNumeric(bounce, schema, "ExitRates", 0.18);
  applyNumeric(bounce, schema, "PageValues", 0);

  return [base, engaged, bounce];
}

export function buildSampleCsv(schema: FeatureSchema): string {
  const columns = schema.raw_input_columns;
  const rows = buildSampleRows(schema).map((row) =>
    columns.map((column) => row[column] ?? ""),
  );
  return toCsv(columns, rows);
}
