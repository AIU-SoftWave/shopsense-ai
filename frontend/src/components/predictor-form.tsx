"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { getValidationIssues, predictSession, toErrorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatFeatureName, formatProbability, formatSigned } from "@/lib/format";
import { buildPayload, type FormValues } from "@/lib/predictor";
import { guidanceHint, numericLimitsFor } from "@/lib/validation";
import type { FeatureSchema, PredictionResponse, ValidationIssue } from "@/lib/types";
import { ShapDriverChart } from "./charts/shap-driver-chart";
import { ProbabilityGauge } from "./charts/probability-gauge";
import { Badge, riskTone } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { EmptyState, InlineAlert, LoadingState, Spinner } from "./ui/states";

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
    if (categorical.dtype === "bool") {
      values[column] = Boolean(categorical.default);
    } else {
      values[column] = String(categorical.default);
    }
  }
  return values;
}

function displayOptionLabel(value: string | number | boolean): string {
  return String(value).replace(/_/g, " ");
}

function numericStep(numeric: NonNullable<FeatureSchema["numeric_features"][string]>, max: number): number | "any" {
  if (numeric.dtype === "int") {
    return 1;
  }
  if (max <= 1) {
    return 0.001;
  }
  return "any";
}

interface ValidationMapping {
  readonly mapped: Record<string, string>;
  readonly extras: readonly string[];
}

function mapPredictorValidationIssues(
  schema: FeatureSchema,
  issues: readonly ValidationIssue[],
): ValidationMapping {
  const known = new Set(schema.raw_input_columns);
  const mapped: Record<string, string> = {};
  const extras: string[] = [];
  for (const issue of issues) {
    const key = issue.loc.at(-1) ?? "";
    if (key && known.has(key)) {
      mapped[key] = issue.msg;
    } else if (key) {
      extras.push(`${key}: ${issue.msg}`);
    } else {
      extras.push(issue.msg);
    }
  }
  return { mapped, extras };
}

function predictorSubmitAction(submitting: boolean): ReactNode {
  if (!submitting) {
    return "Run prediction";
  }
  return (
    <>
      <Spinner className="h-4 w-4 border-white/40 border-t-white" />
      Scoring...
    </>
  );
}

export function PredictorForm({ schema }: { readonly schema: FeatureSchema }) {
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

  function clearResult() {
    setResult(null);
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
    const step = numericStep(numeric, limits.max);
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
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            {hint ?? "Enabled"}
          </label>
          {error ? (
            <p id={`${id}-error`} className="mt-1 text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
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
          aria-describedby={error ? `${id}-error` : undefined}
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
        {error ? (
          <p id={`${id}-error`} className="mt-1 text-xs font-medium text-rose-600">
            {error}
          </p>
        ) : null}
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
    } catch (error_) {
      const issues = getValidationIssues(error_);
      if (issues.length > 0) {
        const { mapped, extras } = mapPredictorValidationIssues(schema, issues);
        setFieldErrors(mapped);
        setFormError(
          extras.length > 0
            ? `The backend rejected this session: ${extras.join("; ")}`
            : "The backend rejected this session. Review the highlighted fields and try again.",
        );
      } else {
        setFormError(toErrorMessage(error_));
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
                Reset form
              </Button>
            }
          />
          <form onSubmit={handleSubmit} noValidate aria-busy={submitting}>
            <CardBody className="space-y-6">
              {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}

              <fieldset disabled={submitting}>
                <legend className="mb-3 text-sm font-semibold text-slate-900">Engagement</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {ENGAGEMENT_COLUMNS.filter((column) => schema.numeric_features[column]).map(
                    (column) => renderNumericField(column),
                  )}
                </div>
              </fieldset>

              <fieldset disabled={submitting}>
                <legend className="mb-3 text-sm font-semibold text-slate-900">
                  Rates &amp; value
                </legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {VALUE_COLUMNS.filter((column) => schema.numeric_features[column]).map((column) =>
                    renderNumericField(column),
                  )}
                </div>
              </fieldset>

              <fieldset disabled={submitting}>
                <legend className="mb-3 text-sm font-semibold text-slate-900">Session context</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {categoricalColumns.map((column) => renderCategoricalField(column))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <Button type="submit" disabled={submitting}>
                  {predictorSubmitAction(submitting)}
                </Button>
                <Button variant="secondary" onClick={clearResult} disabled={submitting}>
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
                  <Badge tone={riskTone(result.risk_band)}>
                    {result.risk_band} purchase likelihood
                  </Badge>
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
                    <dt className="text-slate-500">Likelihood band</dt>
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
