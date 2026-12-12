import type {
  CategoricalFeatureSchema,
  FeatureSchema,
  NumericFeatureSchema,
  SessionInput,
} from "./types";
import { formatLimit, numericLimitsFor } from "./validation";

export type FormValues = Record<string, string | boolean>;

type FieldValidation =
  | { value: string | number | boolean }
  | { error: string };

function validateNumericValue(
  column: string,
  numeric: NumericFeatureSchema,
  value: string | boolean | undefined,
): FieldValidation {
  const raw = String(value ?? "").trim();
  if (raw === "") {
    return { error: "This field is required." };
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return { error: "Enter a valid number." };
  }
  if (numeric.dtype === "int" && !Number.isInteger(parsed)) {
    return { error: "Enter a whole number." };
  }

  const limits = numericLimitsFor(column, numeric);
  if (parsed < limits.min || parsed > limits.max) {
    return {
      error: `Must be between ${formatLimit(limits.min)} and ${formatLimit(limits.max)}.`,
    };
  }
  return { value: parsed };
}

function validateCategoricalValue(
  categorical: CategoricalFeatureSchema,
  value: string | boolean | undefined,
): FieldValidation {
  if (categorical.dtype === "bool") {
    return { value: Boolean(value) };
  }

  const raw = String(value ?? "");
  if (raw === "") {
    return { error: "This field is required." };
  }
  if (!categorical.allowed_values.map(String).includes(raw)) {
    return { error: "Choose a valid option." };
  }
  if (categorical.dtype === "int") {
    return { value: Number(raw) };
  }
  return { value: raw };
}

export function buildPayload(
  schema: FeatureSchema,
  values: FormValues,
): { payload: SessionInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const payload: Record<string, unknown> = {};

  for (const column of schema.raw_input_columns) {
    const numeric = schema.numeric_features[column];
    const categorical = schema.categorical_features[column];
    let validation: FieldValidation;
    if (numeric) {
      validation = validateNumericValue(column, numeric, values[column]);
    } else if (categorical) {
      validation = validateCategoricalValue(categorical, values[column]);
    } else {
      validation = { error: "No validation schema is available for this field." };
    }

    if ("error" in validation) {
      errors[column] = validation.error;
    } else {
      payload[column] = validation.value;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { payload: null, errors };
  }
  return { payload: payload as unknown as SessionInput, errors };
}
