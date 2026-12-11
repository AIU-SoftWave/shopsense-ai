"use client";

import { useState, type FormEvent } from "react";

import { getValidationIssues, predictSession, toErrorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatFeatureName, formatProbability, formatSigned } from "@/lib/format";
import { formatLimit, guidanceHint, numericLimitsFor } from "@/lib/validation";
import type {
  FeatureSchema,
  PredictionResponse,
  SessionInput,
} from "@/lib/types";
import { ShapDriverChart } from "./charts/shap-driver-chart";
import { ProbabilityGauge } from "./charts/probability-gauge";
import { Badge, riskTone } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { EmptyState, InlineAlert, LoadingState, Spinner } from "./ui/states";

type FormValues = Record<string, string | boolean>;

const LABELS: Record<string, string> = {
  Administrative: "Administrative pages",
  Administrative_Duration: "Administrative duration (s)",
  Informational: "Informational pages",
  Informational_Duration: "Informational duration (s)",
  ProductRelated: "Product-related pages",
  ProductRelated_Duration: "Product-related duration (s)",
  BounceRates: "Bounce rate",
  ExitRates: "Exit rate",
  PageValues: "Page values",
  SpecialDay: "Special day proximity",
  Month: "Month",
  OperatingSystems: "Operating system",
  Browser: "Browser",
  Region: "Region",
  TrafficType: "Traffic type",
  VisitorType: "Visitor type",
  Weekend: "Weekend session",
};

const HINTS: Record<string, string> = {
  BounceRates: "Between 0 and 0.2",
  ExitRates: "Between 0 and 0.2",
  SpecialDay: "0 = no special day, 1 = closest to a special day",
  PageValues: "Higher values indicate more valuable pages visited",
  Weekend: "Was this session on a weekend?",
};

const ENGAGEMENT_COLUMNS = [
  "Administrative",
  "Administrative_Duration",
  "Informational",
  "Informational_Duration",
  "ProductRelated",
  "ProductRelated_Duration",
];

const VALUE_COLUMNS = ["BounceRates", "ExitRates", "PageValues", "SpecialDay"];

function buildInitialValues(schema: FeatureSchema): FormValues {
  const values: FormValues = {};
  for (const column of schema.raw_input_columns) {
    const numeric = schema.numeric_features[column];
    if (numeric) {
      values[column] = String(numeric.default);
      continue;
    }
    const categorical = schema.categorical_features[column];
    if (!categorical) {
      continue;
    }
    values[column] =
      categorical.dtype === "bool" ? Boolean(categorical.default) : String(categorical.default);
  }
  return values;
}

function buildPayload(
  schema: FeatureSchema,
  values: FormValues,
): { payload: SessionInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const payload: Record<string, unknown> = {};

  for (const column of schema.raw_input_columns) {
    const numeric = schema.numeric_features[column];
    if (numeric) {
      const limits = numericLimitsFor(column, numeric);
      const raw = String(values[column] ?? "").trim();
      if (raw === "") {
        errors[column] = "This field is required.";
        continue;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        errors[column] = "Enter a valid number.";
        continue;
      }
      if (numeric.dtype === "int" && !Number.isInteger(parsed)) {
        errors[column] = "Enter a whole number.";
        continue;
      }
      if (parsed < limits.min || parsed > limits.max) {
        errors[column] = `Must be between ${formatLimit(limits.min)} and ${formatLimit(
          limits.max,
        )}.`;
        continue;
      }
      payload[column] = parsed;
      continue;
    }

    const categorical = schema.categorical_features[column];
    if (!categorical) {
      errors[column] = "No validation schema is available for this field.";
      continue;
    }
    if (categorical.dtype === "bool") {
      payload[column] = Boolean(values[column]);
      continue;
    }
    const raw = String(values[column] ?? "");
    if (raw === "") {
      errors[column] = "This field is required.";
      continue;
    }
    if (!categorical.allowed_values.map(String).includes(raw)) {
      errors[column] = "Choose a valid option.";
      continue;
    }
    payload[column] = categorical.dtype === "int" ? Number(raw) : raw;
  }

  if (Object.keys(errors).length > 0) {
    return { payload: null, errors };
  }
  return { payload: payload as unknown as SessionInput, errors };
}

function displayOptionLabel(value: string | number | boolean): string {
  return String(value).replace(/_/g, " ");
}

export function PredictorForm({ schema }: { schema: FeatureSchema }) {
  const [values, setValues] = useState<FormValues>(() => buildInitialValues(schema));
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const categoricalColumns = schema.raw_input_columns.filter(
    (column) => schema.categorical_features[column],
  );

  function setValue(column: string, value: string | boolean) {
    setValues((previous) => ({ ...previous, [column]: value }));
    setFieldErrors((previous) => {
      if (!(column in previous)) {
        return previous;
      }
      const next = { ...previous };
      delete next[column];
      return next;
    });
  }

  function resetDefaults() {
    setValues(buildInitialValues(schema));
    setResult(null);
    setFieldErrors({});
    setFormError(null);
  }

  function renderNumericField(column: string) {
    const numeric = schema.numeric_features[column];
    if (!numeric) {
      return null;
    }
    const id = `field-${column}`;
    const error = fieldErrors[column];
    const current = values[column];
    const value = typeof current === "string" ? current : "";
    const limits = numericLimitsFor(column, numeric);
    const step = numeric.dtype === "int" ? 1 : limits.max <= 1 ? 0.001 : "any";
    const hint =
      [HINTS[column], guidanceHint(column, schema)].filter(Boolean).join(" ") || undefined;
    const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ");

    return (
      <div key={column}>
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {LABELS[column] ?? formatFeatureName(column)}
        </label>
        <input
          id={id}
          name={column}
          type="number"
          inputMode={numeric.dtype === "int" ? "numeric" : "decimal"}
          min={limits.min}
          max={limits.max}
          step={step}
          value={value}
          onChange={(event) => setValue(column, event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={cn(
            "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2",
            error
              ? "border-rose-300 focus:border-rose-400 focus:ring-rose-200"
              : "border-slate-300 focus:border-indigo-400 focus:ring-indigo-200",
          )}
        />
        {hint ? (
          <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={`${id}-error`} className="mt-1 text-xs font-medium text-rose-600">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  function renderCategoricalField(column: string) {
    const categorical = schema.categorical_features[column];
    if (!categorical) {
      return null;
    }
    const id = `field-${column}`;
    const error = fieldErrors[column];
    const label = LABELS[column] ?? formatFeatureName(column);
    const hint = HINTS[column];

    if (categorical.dtype === "bool") {
      return (
        <div key={column} className="flex flex-col justify-end">
          <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
          <label
            htmlFor={id}
            className="flex h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm"
          >
            <input
              id={id}
              name={column}
              type="checkbox"
              checked={Boolean(values[column])}
              onChange={(event) => setValue(column, event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            {hint ?? "Enabled"}
          </label>
          {error ? <p className="mt-1 text-xs font-medium text-rose-600">{error}</p> : null}
        </div>
      );
    }

    return (
      <div key={column}>
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
        <select
          id={id}
          name={column}
          value={String(values[column] ?? "")}
          onChange={(event) => setValue(column, event.target.value)}
          aria-invalid={Boolean(error)}
          className={cn(
            "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2",
            error
              ? "border-rose-300 focus:border-rose-400 focus:ring-rose-200"
              : "border-slate-300 focus:border-indigo-400 focus:ring-indigo-200",
          )}
        >
          {categorical.allowed_values.map((option) => (
            <option key={String(option)} value={String(option)}>
              {displayOptionLabel(option)}
            </option>
          ))}
        </select>
        {error ? <p className="mt-1 text-xs font-medium text-rose-600">{error}</p> : null}
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setResult(null);

    const { payload, errors } = buildPayload(schema, values);
    if (!payload) {
      setFieldErrors(errors);
      setFormError("Please fix the highlighted fields before running a prediction.");
      return;
    }

    setSubmitting(true);
    try {
      const prediction = await predictSession(payload);
      setResult(prediction);
    } catch (error) {
      const issues = getValidationIssues(error);
      if (issues.length > 0) {
        const known = new Set(schema.raw_input_columns);
        const mapped: Record<string, string> = {};
        const extras: string[] = [];
        for (const issue of issues) {
          const key = issue.loc[issue.loc.length - 1] ?? "";
          if (key && known.has(key)) {
            mapped[key] = issue.msg;
          } else {
            extras.push(key ? `${key}: ${issue.msg}` : issue.msg);
          }
        }
        setFieldErrors(mapped);
        setFormError(
          extras.length > 0
            ? `The backend rejected this session: ${extras.join("; ")}`
            : "The backend rejected this session. Review the highlighted fields and try again.",
        );
      } else {
        setFormError(toErrorMessage(error));
      }
      setResult(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live inference"
        title="Live session predictor"
        description="Score one browsing session with the trained classifier, assign its K-Means persona, and explain the prediction with local SHAP values. Defaults come from feature_schema.json."
        actions={<Badge tone="brand">POST /api/predict</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Session inputs"
            description="17 raw session attributes, validated against artifact-derived bounds."
            action={
              <Button variant="ghost" size="sm" onClick={resetDefaults} disabled={submitting}>
                Reset defaults
              </Button>
            }
          />
          <form onSubmit={handleSubmit} noValidate aria-busy={submitting}>
            <CardBody className="space-y-6">
              {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}

              <fieldset>
                <legend className="mb-3 text-sm font-semibold text-slate-900">Engagement</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {ENGAGEMENT_COLUMNS.filter((column) => schema.numeric_features[column]).map(
                    (column) => renderNumericField(column),
                  )}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-3 text-sm font-semibold text-slate-900">
                  Rates &amp; value
                </legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {VALUE_COLUMNS.filter((column) => schema.numeric_features[column]).map((column) =>
                    renderNumericField(column),
                  )}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-3 text-sm font-semibold text-slate-900">Session context</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {categoricalColumns.map((column) => renderCategoricalField(column))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Spinner className="h-4 w-4 border-white/40 border-t-white" />
                      Scoring...
                    </>
                  ) : (
                    "Run prediction"
                  )}
                </Button>
                <Button variant="secondary" onClick={resetDefaults} disabled={submitting}>
                  Clear result
                </Button>
              </div>
            </CardBody>
          </form>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="Prediction result"
            description="Classifier probability, tuned decision threshold, and K-Means persona."
            action={
              result ? (
                <Badge tone={result.will_purchase ? "success" : "neutral"}>
                  {result.will_purchase ? "Predicted purchase" : "No purchase"}
                </Badge>
              ) : undefined
            }
          />
          <CardBody className="flex flex-1 flex-col justify-center">
            {submitting ? (
              <LoadingState label="Running classifier, K-Means and SHAP..." />
            ) : result ? (
              <div>
                <ProbabilityGauge
                  probability={result.purchase_probability}
                  threshold={result.threshold}
                  riskBand={result.risk_band}
                />
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Badge tone={result.will_purchase ? "success" : "neutral"}>
                    {result.will_purchase ? "Predicted to purchase" : "Not predicted to purchase"}
                  </Badge>
                  <Badge tone={riskTone(result.risk_band)}>{result.risk_band} risk</Badge>
                  <Badge tone="brand">{result.persona_name}</Badge>
                </div>
                <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm">
                  <div>
                    <dt className="text-slate-500">Purchase probability</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {formatProbability(result.purchase_probability, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Decision threshold</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {formatProbability(result.threshold, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Risk band</dt>
                    <dd className="mt-1 font-semibold text-slate-900">{result.risk_band}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Cluster</dt>
                    <dd className="mt-1 font-semibold text-slate-900">{result.cluster_id}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <EmptyState
                title="No prediction yet"
                message="Adjust the session inputs and run a prediction to see the purchase probability gauge, visitor persona, and SHAP drivers."
              />
            )}
          </CardBody>
        </Card>
      </div>

      {result ? (
        <Card>
          <CardHeader
            title="SHAP drivers"
            description="Top features by absolute contribution. Green pushes the prediction toward purchase; red pushes away."
            action={<Badge tone="info">{result.top_shap_drivers.length} drivers</Badge>}
          />
          <CardBody className="grid gap-6 lg:grid-cols-2">
            <ShapDriverChart drivers={result.top_shap_drivers} />
            <ul className="space-y-2">
              {result.top_shap_drivers.map((driver) => (
                <li
                  key={driver.feature}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        driver.shap_value >= 0 ? "bg-emerald-500" : "bg-rose-500",
                      )}
                    />
                    <span className="truncate font-medium text-slate-800">
                      {formatFeatureName(driver.feature)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs",
                      driver.shap_value >= 0 ? "text-emerald-700" : "text-rose-700",
                    )}
                  >
                    {formatSigned(driver.shap_value, 4)}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
