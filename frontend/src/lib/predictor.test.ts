import { describe, expect, it } from "vitest";

import { buildPayload, type FormValues } from "./predictor";
import type { FeatureSchema } from "./types";

const RAW_INPUT_COLUMNS = [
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
];

const numericTypes: Record<string, "int" | "float"> = {
  Administrative: "int",
  Administrative_Duration: "float",
  Informational: "int",
  Informational_Duration: "float",
  ProductRelated: "int",
  ProductRelated_Duration: "float",
  BounceRates: "float",
  ExitRates: "float",
  PageValues: "float",
  SpecialDay: "float",
  OperatingSystems: "int",
  Browser: "int",
  Region: "int",
  TrafficType: "int",
};

const schema: FeatureSchema = {
  raw_input_columns: RAW_INPUT_COLUMNS,
  numeric_features: Object.fromEntries(
    Object.entries(numericTypes).map(([column, dtype]) => [
      column,
      {
        dtype,
        min: 0,
        p5: 0,
        median: 1,
        p95: 10,
        max: 1000,
        default: column === "BounceRates" || column === "ExitRates" ? 0.1 : 1,
      },
    ]),
  ) as FeatureSchema["numeric_features"],
  categorical_features: {
    Month: {
      dtype: "str",
      allowed_values: ["Feb", "Mar", "May", "June", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      default: "Feb",
    },
    VisitorType: {
      dtype: "str",
      allowed_values: ["Returning_Visitor", "New_Visitor", "Other"],
      default: "Returning_Visitor",
    },
    Weekend: { dtype: "bool", allowed_values: [false, true], default: false },
  },
  what_if_presets: [],
};

function defaultValues(): FormValues {
  const values: FormValues = {};
  for (const column of schema.raw_input_columns) {
    const numeric = schema.numeric_features[column];
    values[column] = numeric
      ? String(numeric.default)
      : schema.categorical_features[column].dtype === "bool"
        ? Boolean(schema.categorical_features[column].default)
        : String(schema.categorical_features[column].default);
  }
  return values;
}

describe("buildPayload", () => {
  it("converts all 17 inputs to their API types", () => {
    const values = {
      ...defaultValues(),
      Administrative: "4",
      Administrative_Duration: "12.5",
      BounceRates: "0.2",
      Month: "Mar",
      VisitorType: "New_Visitor",
      Weekend: true,
    };

    const result = buildPayload(schema, values);

    expect(result.errors).toEqual({});
    expect(Object.keys(result.payload ?? {})).toHaveLength(17);
    expect(result.payload).toMatchObject({
      Administrative: 4,
      Administrative_Duration: 12.5,
      BounceRates: 0.2,
      Month: "Mar",
      VisitorType: "New_Visitor",
      Weekend: true,
    });
  });

  it("rejects fractional integers, values outside backend bounds, and invalid categories", () => {
    const values = {
      ...defaultValues(),
      Administrative: "1.5",
      ProductRelated: "5001",
      BounceRates: "not-a-number",
      Month: "January",
    };

    const result = buildPayload(schema, values);

    expect(result.payload).toBeNull();
    expect(result.errors).toMatchObject({
      Administrative: "Enter a whole number.",
      ProductRelated: "Must be between 0 and 5,000.",
      BounceRates: "Enter a valid number.",
      Month: "Choose a valid option.",
    });
  });

  it("accepts inclusive backend bounds and keeps numeric strings numeric", () => {
    const values = {
      ...defaultValues(),
      ProductRelated: "5000",
      BounceRates: "0.2",
      ExitRates: "0",
    };

    const result = buildPayload(schema, values);

    expect(result.errors).toEqual({});
    expect(result.payload?.ProductRelated).toBe(5000);
    expect(result.payload?.BounceRates).toBe(0.2);
    expect(result.payload?.ExitRates).toBe(0);
  });
});
