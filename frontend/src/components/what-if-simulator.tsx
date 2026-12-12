"use client";

import { useMemo, useState, type ReactNode } from "react";

import { getValidationIssues, predictWhatIf, toErrorMessage } from "@/lib/api";
import { formatFeatureName } from "@/lib/format";
import { buildPayload, type FormValues } from "@/lib/predictor";
import type { FeatureSchema, SessionInput, WhatIfPreset, WhatIfResponse } from "@/lib/types";
import {
  CONTROL_FIELDS,
  buildPreset,
  diffSessions,
  formatInputValue,
  isWhatIfStale,
  mapWhatIfValidationIssues,
  sessionToFormValues,
} from "@/lib/what-if";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { InlineAlert, Spinner } from "./ui/states";
import { ComparisonPanel, PresetList, SessionControls, ShapShiftSection } from "./what-if-sections";

interface LastRun {
  readonly baseline: SessionInput;
  readonly modified: SessionInput;
}

function defaultSession(schema: FeatureSchema): SessionInput {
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
  const { payload } = buildPayload(schema, values);
  if (!payload) {
    throw new Error("Could not build a valid default baseline session from the feature schema.");
  }
  return payload;
}

function submitLabel(submitting: boolean): ReactNode {
  if (!submitting) {
    return "Run analysis";
  }
  return (
    <>
      <Spinner className="h-4 w-4 border-white/40 border-t-white" />
      Running analysis...
    </>
  );
}

export function WhatIfSimulator({ schema }: { readonly schema: FeatureSchema }) {
  const presets = useMemo(() => schema.what_if_presets.map(buildPreset), [schema.what_if_presets]);
  const initialBaseline = useMemo<SessionInput>(() => {
    const first = presets[0];
    return first ? first.baseline : defaultSession(schema);
  }, [presets, schema]);

  const [baseline, setBaseline] = useState<SessionInput>(initialBaseline);
  const [values, setValues] = useState<FormValues>(() => sessionToFormValues(initialBaseline));
  const [result, setResult] = useState<WhatIfResponse | null>(null);
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const currentPayload = useMemo(() => buildPayload(schema, values), [schema, values]);

  const currentChanges = useMemo(() => {
    if (!currentPayload.payload) {
      return [];
    }
    return diffSessions(baseline, currentPayload.payload, schema.raw_input_columns);
  }, [baseline, currentPayload.payload, schema.raw_input_columns]);

  const stale = useMemo(() => {
    if (!result) {
      return false;
    }
    return isWhatIfStale(lastRun, baseline, currentPayload.payload, schema.raw_input_columns);
  }, [baseline, currentPayload.payload, lastRun, result, schema.raw_input_columns]);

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

  function applyRunError(error_: unknown) {
    const issues = getValidationIssues(error_);
    if (issues.length === 0) {
      setFormError(toErrorMessage(error_));
      return;
    }
    const { mapped, extras } = mapWhatIfValidationIssues(issues, CONTROL_FIELDS);
    setFieldErrors(mapped);
    setFormError(
      extras.length > 0
        ? `The backend rejected this session: ${extras.join("; ")}`
        : "The backend rejected this session. Review the highlighted fields and try again.",
    );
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
      setLastRun({ baseline: baselinePayload.payload, modified: modifiedSession });
    } catch (error_) {
      applyRunError(error_);
      setResult(null);
      setLastRun(null);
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
    setLastRun(null);
    setFormError(null);
    setFieldErrors({});
    setActivePresetId(null);
  }

  function clearResults() {
    setResult(null);
    setLastRun(null);
    setFormError(null);
    setFieldErrors({});
  }

  function renderChangesSummary(): ReactNode {
    if (!currentPayload.payload) {
      return (
        <span className="font-medium text-amber-700">
          Invalid input — correct the highlighted value before running analysis.
        </span>
      );
    }
    if (currentChanges.length === 0) {
      return "none — the modified session currently matches the baseline.";
    }
    return currentChanges
      .map(
        (change) =>
          `${formatFeatureName(change.feature)} ${formatInputValue(change.baseline)} → ${formatInputValue(change.modified)}`,
      )
      .join("; ");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bonus task 2 · Live counterfactuals"
        title="What-If simulator"
        description="Change key session features, then re-run the real classifier, K-Means persona assignment and SHAP explainer on both the baseline and the modified session."
        actions={<Badge tone="brand">POST /api/what-if</Badge>}
      />

      <PresetList
        presets={presets}
        activePresetId={activePresetId}
        submitting={submitting}
        onSelect={(preset) => void handlePreset(preset)}
      />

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

            <SessionControls
              schema={schema}
              values={values}
              baseline={baseline}
              fieldErrors={fieldErrors}
              submitting={submitting}
              onSetValue={setValue}
            />

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="font-medium">Changed inputs: </span>
              {renderChangesSummary()}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <Button type="button" onClick={() => void handleRun()} disabled={submitting}>
                {submitLabel(submitting)}
              </Button>
              <Button variant="secondary" onClick={clearResults} disabled={submitting}>
                Clear results
              </Button>
            </div>
          </CardBody>
        </Card>

        <ComparisonPanel result={result} submitting={submitting} stale={stale} />
      </div>

      {result ? <ShapShiftSection result={result} /> : null}
    </div>
  );
}
