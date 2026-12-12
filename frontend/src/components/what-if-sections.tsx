"use client";

import { cn } from "@/lib/cn";
import { formatFeatureName, formatProbability, formatSigned, stripParentheticalSuffix } from "@/lib/format";
import type { FormValues } from "@/lib/predictor";
import type {
  FeatureSchema,
  SessionInput,
  WhatIfPredictionResponse,
  WhatIfPreset,
  WhatIfResponse,
} from "@/lib/types";
import {
  SLIDER_CONFIG,
  SLIDER_FIELDS,
  deltaBadgeTone,
  formatInputValue,
  formatProbabilityDelta,
  numberInputConfig,
} from "@/lib/what-if";
import { ProbabilityGauge } from "./charts/probability-gauge";
import { ShapDriverChart } from "./charts/shap-driver-chart";
import { Badge } from "./ui/badge";
import { Card, CardBody, CardHeader } from "./ui/card";
import { EmptyState, InlineAlert, LoadingState } from "./ui/states";

export const WHAT_IF_DISCLAIMER =
  "Note: Model predictions reflect learned statistical associations, not causation.";

const SLIDER_LABELS: Record<string, string> = {
  PageValues: "PageValues",
  BounceRates: "BounceRates",
  ExitRates: "ExitRates",
  ProductRelated_Duration: "ProductRelated_Duration (seconds)",
  ProductRelated: "ProductRelated (pages)",
};

export function PresetList({
  presets,
  activePresetId,
  submitting,
  onSelect,
}: {
  readonly presets: readonly WhatIfPreset[];
  readonly activePresetId: string | null;
  readonly submitting: boolean;
  readonly onSelect: (preset: WhatIfPreset) => void;
}) {
  return (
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
            onClick={() => onSelect(preset)}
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
  );
}

export function SessionControls({
  schema,
  values,
  baseline,
  fieldErrors,
  submitting,
  onSetValue,
}: {
  readonly schema: FeatureSchema;
  readonly values: FormValues;
  readonly baseline: SessionInput;
  readonly fieldErrors: Record<string, string>;
  readonly submitting: boolean;
  readonly onSetValue: (column: string, value: string | boolean) => void;
}) {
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
    <fieldset disabled={submitting} className="space-y-5">
      {SLIDER_FIELDS.map((field) => {
        const config = SLIDER_CONFIG[field];
        const inputConfig = numberInputConfig(schema, field);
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
                onChange={(event) => onSetValue(field, event.target.value)}
                aria-describedby={error ? `${id}-error` : undefined}
                aria-invalid={Boolean(error)}
                className="w-full accent-indigo-600"
              />
              <input
                type="number"
                aria-label={`${SLIDER_LABELS[field]} value`}
                min={inputConfig?.min}
                max={inputConfig?.max}
                step={inputConfig?.step}
                value={String(values[field] ?? "")}
                onChange={(event) => onSetValue(field, event.target.value)}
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
            onChange={(event) => onSetValue("Month", event.target.value)}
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
            onChange={(event) => onSetValue("VisitorType", event.target.value)}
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
            onChange={(event) => onSetValue("Weekend", event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Weekend session</span>
        </label>
        <p className="mt-1 text-xs text-slate-500">
          Baseline: {formatInputValue(baseline.Weekend)}
        </p>
      </div>
    </fieldset>
  );
}

function SideResult({
  title,
  side,
}: {
  readonly title: string;
  readonly side: WhatIfPredictionResponse;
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
        <Badge tone="brand">{stripParentheticalSuffix(side.persona_name)}</Badge>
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

function ComparisonBody({
  result,
  submitting,
  stale,
}: {
  readonly result: WhatIfResponse | null;
  readonly submitting: boolean;
  readonly stale: boolean;
}) {
  if (submitting) {
    return <LoadingState label="Running classifier, K-Means and SHAP on both sessions..." />;
  }
  if (!result) {
    return (
      <EmptyState
        title="No comparison yet"
        message="Pick a preset scenario or adjust the modified session, then run the analysis to compare real model outputs side by side."
      />
    );
  }
  return (
    <div className="space-y-6">
      {stale ? (
        <InlineAlert tone="info">Inputs edited — click Run analysis to refresh.</InlineAlert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <SideResult title="Baseline" side={result.baseline} />
        <SideResult title="Modified" side={result.modified} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Badge tone={deltaBadgeTone(result.probability_delta)}>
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
        Probability delta = modified purchase probability − baseline purchase probability,
        shown in percentage points (pp). Cluster IDs are labels, not an ordering — a persona
        shift is not by itself an improvement.
      </p>

      <dl className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm">
        <div>
          <dt className="text-slate-500">Baseline persona</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {stripParentheticalSuffix(result.baseline.persona_name)} (cluster{" "}
            {result.baseline.cluster_id})
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Modified persona</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {stripParentheticalSuffix(result.modified.persona_name)} (cluster{" "}
            {result.modified.cluster_id})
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
  );
}

export function ComparisonPanel({
  result,
  submitting,
  stale,
}: {
  readonly result: WhatIfResponse | null;
  readonly submitting: boolean;
  readonly stale: boolean;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Comparison results"
        description="Every value below comes from POST /api/what-if — no client-side prediction."
      />
      <CardBody className="flex flex-1 flex-col gap-4">
        <InlineAlert tone="warning">{WHAT_IF_DISCLAIMER}</InlineAlert>
        <ComparisonBody result={result} submitting={submitting} stale={stale} />
      </CardBody>
    </Card>
  );
}

function formatShapValue(value: number | null): string {
  return value === null ? "Not in top 5" : formatSigned(value, 4);
}

export function ShapShiftSection({ result }: { readonly result: WhatIfResponse }) {
  return (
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
          description="Exact SHAP value change (modified − baseline) for features in either top-5 list, taken from the full TreeExplainer vectors on both sides."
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
                    <td className="px-2 py-2 font-mono text-xs">{formatShapValue(shift.baseline_shap_value)}</td>
                    <td className="px-2 py-2 font-mono text-xs">{formatShapValue(shift.modified_shap_value)}</td>
                    <td className="px-2 py-2 font-mono text-xs">{formatShapValue(shift.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
