"use client";

import { useMemo, useState } from "react";

import { getValidationIssues, predictWhatIf, toErrorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatFeatureName, formatProbability, formatSigned } from "@/lib/format";
import { buildPayload, type FormValues } from "@/lib/predictor";
import type { FeatureSchema, SessionInput, WhatIfPreset } from "@/lib/types";
import {
  SLIDER_CONFIG,
  SLIDER_FIELDS,
  buildPreset,
  diffSessions,
  formatInputValue,
  formatProbabilityDelta,
  sessionToFormValues,
} from "@/lib/what-if";
import { ProbabilityGauge } from "./charts/probability-gauge";
import { ShapDriverChart } from "./charts/shap-driver-chart";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { EmptyState, InlineAlert, LoadingState, Spinner } from "./ui/states";

const DISCLAIMER = "Note: Model predictions reflect learned statistical associations, not causation.";

const SLIDER_LABELS: Record<string, string> = {
  PageValues: "PageValues",
  BounceRates: "BounceRates",
  ExitRates: "ExitRates",
  ProductRelated_Duration: "ProductRelated_Duration (seconds)",
  ProductRelated: "ProductRelated (pages)",
};

function defaultSession(schema: FeatureSchema): SessionInput {
  const values: FormValues = {};
  for (const column of schema.raw_input_columns) {
    const numeric = schema.numeric_features[column];
    if (numeric) {
      values[column] = String(numeric.default);
      continue;
    }
    const categorical = schema.categorical_features[column];
    values[column] =
      categorical.dtype === "bool" ? Boolean(categorical.default) : String(categorical.default);
  }
  const { payload } = buildPayload(schema, values);
  if (!payload) {
    throw new Error("Could not build a valid default baseline session from the feature schema.");
  }
  return payload;
}

function SideResult({
  title,
  side,
}: {
  readonly title: string;
  readonly side: import("@/lib/types").WhatIfPredictionResponse;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
      <h3 className="text-center text-sm font-semibold tracking-wide text-slate-700 uppercase">
        {title}
      </h3>
      <ProbabilityGauge
        probability={side.purchase_probability}
        threshold={side.threshold}
        riskBand={side.risk_band}
      />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <Badge tone={side.will_purchase ? "success" : "neutral"}>
          {side.will_purchase ? "Predicted purchase" : "No purchase predicted"}
        </Badge>
        <Badge tone="brand">{side.persona_name}</Badge>
        <Badge tone="neutral">Cluster {side.cluster_id}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-center text-sm">
        <div>
          <dt className="text-slate-500">Purchase probability</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {formatProbability(side.purchase_probability, 2)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">No-purchase probability</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {formatProbability(side.class_probabilities.no_purchase ?? 1 - side.purchase_probability, 2)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function WhatIfSimulator({ schema }: { readonly schema: FeatureSchema }) {
  const presets = useMemo(
    () => schema.what_if_presets.map(buildPreset),
    [schema.what_if_presets],
  );
  const initialBaseline = useMemo<SessionInput>(() => {
    const first = presets[0];
    return first ? first.baseline : defaultSession(schema);
  }, [presets, schema]);

  const [baseline, setBaseline] = useState<SessionInput>(initialBaseline);
  const [values, setValues] = useState<FormValues>(() => sessionToFormValues(initialBaseline));
  const [result, setResult] = useState<import("@/lib/types").WhatIfResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const currentPayload = useMemo(
    () => buildPayload(schema, values),
    [schema, values],
  );
  const currentChanges = useMemo(() => {
    if (!currentPayload.payload) {
      return [];
    }
    return diffSessions(baseline, currentPayload.payload, schema.raw_input_columns);
  }, [baseline, currentPayload.payload, schema.raw_input_columns]);

  function setValue(column: string, value: string | boolean) {
    setValues((previous) => ({ ...previous, [column]: value }));
    setActivePresetId(null);
    setFieldErrors((previous) => {
      if (!(column in previous)) {
        return previous;
      }
      const next = { ...previous };
      delete next[column];
      return next;
    });
  }

  async function runComparison(baselineSession: SessionInput, modifiedSession: SessionInput) {
    setFormError(null);
    setFieldErrors({});
    const baselinePayload = buildPayload(schema, sessionToFormValues(baselineSession));
    if (!baselinePayload.payload) {
      setFieldErrors(baselinePayload.errors);
      setFormError("The baseline session is invalid. Pick a preset or reset the baseline.");
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const comparison = await predictWhatIf({
        baseline: baselinePayload.payload,
        modified: modifiedSession,
      });
      setResult(comparison);
    } catch (error_) {
      const issues = getValidationIssues(error_);
      if (issues.length > 0) {
        const mapped: Record<string, string> = {};
        for (const issue of issues) {
          const key = issue.loc.at(-1) ?? "";
          const field = key === "baseline" || key === "modified" ? "" : key;
          if (field) {
            mapped[field] = issue.msg;
          }
        }
        setFieldErrors(mapped);
        setFormError("The backend rejected this session. Review the highlighted fields and try again.");
      } else {
        setFormError(toErrorMessage(error_));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRun() {
    if (!currentPayload.payload) {
      setFieldErrors(currentPayload.errors);
      setFormError("Please fix the highlighted fields before running the comparison.");
      return;
    }
    await runComparison(baseline, currentPayload.payload);
  }

  async function handlePreset(preset: WhatIfPreset) {
    setBaseline(preset.baseline);
    setValues(sessionToFormValues(preset.modified));
    setActivePresetId(preset.id);
    await runComparison(preset.baseline, preset.modified);
  }

  function resetToBaseline() {
    setValues(sessionToFormValues(baseline));
    setResult(null);
    setFormError(null);
    setFieldErrors({});
    setActivePresetId(null);
  }

  function sliderValue(field: (typeof SLIDER_FIELDS)[number]): number {
    const config = SLIDER_CONFIG[field];
    const numeric = Number(values[field] ?? config.min);
    if (!Number.isFinite(numeric)) {
      return config.min;
    }
    return Math.min(config.max, Math.max(config.min, numeric));
  }

  const months = schema.categorical_features.Month?.allowed_values ?? [];
  const visitorTypes = schema.categorical_features.VisitorType?.allowed_values ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bonus task 2 · Live counterfactuals"
        title="What-If simulator"
        description="Change key session features, then re-run the real classifier, K-Means persona assignment and SHAP explainer on both the baseline and the modified session."
        actions={<Badge tone="brand">POST /api/what-if</Badge>}
      />

      <Card>
        <CardHeader
          title="One-click preset scenarios"
          description="Each preset starts from its baseline session, applies only the stated changes, and runs the real What-If API immediately."
        />
        <CardBody className="grid gap-3 md:grid-cols-3">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void handlePreset(preset)}
              disabled={submitting}
              aria-pressed={activePresetId === preset.id}
              className={cn(
                "rounded-xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60",
                activePresetId === preset.id
                  ? "border-indigo-300 bg-indigo-50"
                  : "border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/50",
              )}
            >
              <span className="block text-sm font-semibold text-slate-900">{preset.name}</span>
              <span className="mt-1 block text-sm text-slate-600">{preset.description}</span>
            </button>
          ))}
          {presets.length === 0 ? (
            <p className="text-sm text-slate-500">
              No presets were returned by the API feature schema; adjust the baseline below manually.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Modified session"
            description="All other baseline features are preserved unchanged. Nothing is scored until you run the analysis."
            action={
              <Button variant="ghost" size="sm" onClick={resetToBaseline} disabled={submitting}>
                Restore baseline values
              </Button>
            }
          />
          <CardBody className="space-y-5">
            {formError ? <InlineAlert tone="danger">{formError}</InlineAlert> : null}

            <fieldset disabled={submitting} className="space-y-5">
              {SLIDER_FIELDS.map((field) => {
                const config = SLIDER_CONFIG[field];
                const id = `whatif-${field}`;
                const error = fieldErrors[field];
                return (
                  <div key={field}>
                    <div className="flex items-baseline justify-between gap-3">
                      <label htmlFor={id} className="text-sm font-medium text-slate-700">
                        {SLIDER_LABELS[field]}
                      </label>
                      <span className="text-xs text-slate-500">
                        Baseline: {formatInputValue(baseline[field])}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3">
                      <input
                        id={id}
                        type="range"
                        min={config.min}
                        max={config.max}
                        step={config.step}
                        value={sliderValue(field)}
                        onChange={(event) => setValue(field, event.target.value)}
                        aria-describedby={error ? `${id}-error` : undefined}
                        aria-invalid={Boolean(error)}
                        className="w-full accent-indigo-600"
                      />
                      <input
                        type="number"
                        aria-label={`${SLIDER_LABELS[field]} value`}
                        min={config.min}
                        max={config.max}
                        step={config.step}
                        value={String(values[field] ?? "")}
                        onChange={(event) => setValue(field, event.target.value)}
                        aria-invalid={Boolean(error)}
                        className="w-28 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-200"
                      />
                    </div>
                    {error ? (
                      <p id={`${id}-error`} className="mt-1 text-xs font-medium text-rose-600">
                        {error}
                      </p>
                    ) : null}
                  </div>
                );
              })}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="whatif-Month" className="block text-sm font-medium text-slate-700">
                    Month
                  </label>
                  <select
                    id="whatif-Month"
                    value={String(values.Month ?? "")}
                    onChange={(event) => setValue("Month", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  >
                    {months.map((option) => (
                      <option key={String(option)} value={String(option)}>
                        {String(option)}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">
                    Baseline: {formatInputValue(baseline.Month)}
                  </p>
                </div>
                <div>
                  <label htmlFor="whatif-VisitorType" className="block text-sm font-medium text-slate-700">
                    VisitorType
                  </label>
                  <select
                    id="whatif-VisitorType"
                    value={String(values.VisitorType ?? "")}
                    onChange={(event) => setValue("VisitorType", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  >
                    {visitorTypes.map((option) => (
                      <option key={String(option)} value={String(option)}>
                        {String(option).replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">
                    Baseline: {formatInputValue(baseline.VisitorType)}
                  </p>
                </div>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-700">Weekend</span>
                <label
                  htmlFor="whatif-Weekend"
                  className="mt-1 flex h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm"
                >
                  <input
                    id="whatif-Weekend"
                    type="checkbox"
                    checked={Boolean(values.Weekend)}
                    onChange={(event) => setValue("Weekend", event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Weekend session
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Baseline: {formatInputValue(baseline.Weekend)}
                </p>
              </div>
            </fieldset>

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="font-medium">Changed inputs: </span>
              {currentChanges.length > 0
                ? currentChanges
                    .map(
                      (change) =>
                        `${formatFeatureName(change.feature)} ${formatInputValue(change.baseline)} → ${formatInputValue(change.modified)}`,
                    )
                    .join("; ")
                : "none — the modified session currently matches the baseline."}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <Button type="button" onClick={() => void handleRun()} disabled={submitting}>
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4 border-white/40 border-t-white" />
                    Running analysis...
                  </>
                ) : (
                  "Run analysis"
                )}
              </Button>
              <Button variant="secondary" onClick={resetToBaseline} disabled={submitting}>
                Restore baseline
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            title="Comparison results"
            description="Every value below comes from POST /api/what-if — no client-side prediction."
          />
          <CardBody className="flex flex-1 flex-col gap-4">
            <InlineAlert tone="warning">{DISCLAIMER}</InlineAlert>
            {submitting ? (
              <LoadingState label="Running classifier, K-Means and SHAP on both sessions..." />
            ) : result ? (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <SideResult title="Baseline" side={result.baseline} />
                  <SideResult title="Modified" side={result.modified} />
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Badge tone={result.probability_delta > 0 ? "success" : result.probability_delta < 0 ? "danger" : "neutral"}>
                    Probability delta: {formatProbabilityDelta(result.probability_delta)}
                  </Badge>
                  <Badge tone={result.prediction_changed ? "warning" : "neutral"}>
                    {result.prediction_changed ? "Predicted class changed" : "Predicted class unchanged"}
                  </Badge>
                  <Badge tone={result.cluster_changed ? "warning" : "neutral"}>
                    {result.cluster_changed ? "Persona shifted" : "Same persona"}
                  </Badge>
                </div>
                <p className="text-center text-xs text-slate-500">
                  Probability delta = modified purchase probability − baseline purchase
                  probability, shown in percentage points (pp). Cluster IDs are labels, not an
                  ordering — a persona shift is not by itself an improvement.
                </p>

                <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm">
                  <div>
                    <dt className="text-slate-500">Baseline persona</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {result.baseline.persona_name} (cluster {result.baseline.cluster_id})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Modified persona</dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {result.modified.persona_name} (cluster {result.modified.cluster_id})
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Inputs that changed</h3>
                  {result.changed_features.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm text-slate-700">
                      {result.changed_features.map((change) => (
                        <li key={change.feature} className="rounded-lg bg-slate-50 px-3 py-2">
                          {formatFeatureName(change.feature)}:{" "}
                          <span className="font-medium">{formatInputValue(change.baseline)}</span>
                          {" → "}
                          <span className="font-medium">{formatInputValue(change.modified)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">No inputs differ from the baseline.</p>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState
                title="No comparison yet"
                message="Pick a preset scenario or adjust the modified session, then run the analysis to compare real model outputs side by side."
              />
            )}
          </CardBody>
        </Card>
      </div>

      {result ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Baseline SHAP drivers" description="Top features by absolute contribution for the baseline session." />
              <CardBody>
                <ShapDriverChart drivers={result.baseline.top_shap_drivers} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Modified SHAP drivers" description="Top features by absolute contribution for the modified session." />
              <CardBody>
                <ShapDriverChart drivers={result.modified.top_shap_drivers} />
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Feature driver shifts"
              description="SHAP value change (modified − baseline) for features in either top-5 list. “Not in top 5” means the feature was outside that side's top five — it is not zero."
            />
            <CardBody>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th scope="col" className="px-2 py-2 font-medium">Feature</th>
                      <th scope="col" className="px-2 py-2 font-medium">Baseline SHAP</th>
                      <th scope="col" className="px-2 py-2 font-medium">Modified SHAP</th>
                      <th scope="col" className="px-2 py-2 font-medium">Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.shap_shifts.map((shift) => (
                      <tr key={shift.feature} className="border-b border-slate-50">
                        <th scope="row" className="px-2 py-2 font-medium text-slate-800">
                          {formatFeatureName(shift.feature)}
                        </th>
                        <td className="px-2 py-2 font-mono text-xs">
                          {shift.baseline_shap_value === null ? "Not in top 5" : formatSigned(shift.baseline_shap_value, 4)}
                        </td>
                        <td className="px-2 py-2 font-mono text-xs">
                          {shift.modified_shap_value === null ? "Not in top 5" : formatSigned(shift.modified_shap_value, 4)}
                        </td>
                        <td className="px-2 py-2 font-mono text-xs">
                          {shift.delta === null ? "—" : formatSigned(shift.delta, 4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
