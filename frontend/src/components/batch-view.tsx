"use client";

import { useRef, useState } from "react";

import { getOverview, predictBatch, toErrorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { getCsvDataRowsError, MAX_CSV_DATA_ROWS } from "@/lib/csv-records";
import { downloadText, toCsv } from "@/lib/download";
import { formatBytes, formatInt, formatPct, formatProbability } from "@/lib/format";
import { buildSampleCsv } from "@/lib/sample-csv";
import type { BatchResponse, FeatureSchema, OverviewResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { BatchBreakdownCharts, BatchOutcomeChart } from "./charts/batch-summary-charts";
import { Badge, riskTone } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { EmptyState, InlineAlert, LoadingState, Spinner } from "./ui/states";
import { StatCard } from "./ui/stat-card";
import { TBody, THead, Table, Td, Th, Tr } from "./ui/table";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const PREVIEW_LIMIT = 100;

function validateCsvFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".csv")) {
    return "Please choose a .csv file.";
  }
  if (file.size === 0) {
    return "The selected file is empty.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "The file is larger than the 5 MB upload limit.";
  }
  return null;
}

interface RequiredColumnsProps {
  readonly schema: FeatureSchema | null;
  readonly loading: boolean;
  readonly error: string | null;
}

function RequiredColumns({ schema, loading, error }: RequiredColumnsProps) {
  if (schema) {
    return (
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Required columns
        </p>
        <div className="flex flex-wrap gap-1.5">
          {schema.raw_input_columns.map((column) => (
            <Badge key={column} tone="neutral">
              {column}
            </Badge>
          ))}
        </div>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Spinner className="h-4 w-4" />
        Loading feature schema...
      </div>
    );
  }
  return (
    <InlineAlert tone="warning">
      {error ?? "Feature schema unavailable; sample CSV download is disabled."}
    </InlineAlert>
  );
}

export function BatchView() {
  const schemaQuery = useApi<OverviewResponse>(getOverview);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validatingFile, setValidatingFile] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<BatchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileValidationId = useRef(0);

  const schema: FeatureSchema | null = schemaQuery.data?.feature_schema ?? null;

  function resetFileInput() {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function clearUploadState() {
    fileValidationId.current += 1;
    setSelectedFile(null);
    setValidatingFile(false);
    setFileError(null);
    setError(null);
    setResult(null);
    resetFileInput();
  }

  async function acceptFile(file: File | null) {
    if (!file) {
      clearUploadState();
      return;
    }
    const validationId = ++fileValidationId.current;
    const validationError = validateCsvFile(file);
    setSelectedFile(null);
    setValidatingFile(false);
    setFileError(null);
    setError(null);
    setResult(null);
    resetFileInput();
    if (validationError) {
      setFileError(validationError);
      return;
    }
    setValidatingFile(true);
    try {
      const csvError = getCsvDataRowsError(await file.text());
      if (validationId !== fileValidationId.current) {
        return;
      }
      if (csvError) {
        setFileError(csvError);
        return;
      }
      setSelectedFile(file);
    } catch (error_) {
      if (validationId === fileValidationId.current) {
        setFileError(`Could not read the selected CSV file: ${toErrorMessage(error_)}`);
      }
    } finally {
      if (validationId === fileValidationId.current) {
        setValidatingFile(false);
      }
    }
  }

  function clearAll() {
    clearUploadState();
  }

  async function handleScore() {
    if (!selectedFile) {
      setFileError("Choose a CSV file to score.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const response = await predictBatch(selectedFile);
      setResult(response);
    } catch (error_) {
      setError(toErrorMessage(error_));
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadSample() {
    if (!schema) {
      return;
    }
    downloadText("shopsense-sample-sessions.csv", buildSampleCsv(schema), "text/csv");
  }

  function handleExport() {
    if (!result) {
      return;
    }
    const columns = [
      "row",
      "purchase_probability",
      "will_purchase",
      "risk_band",
      "persona_name",
      "cluster_id",
    ];
    const rows = result.rows.map((row) => [
      row.row,
      row.purchase_probability,
      row.will_purchase,
      row.risk_band,
      row.persona_name,
      row.cluster_id,
    ]);
    downloadText("shopsense-batch-scored.csv", toCsv(columns, rows), "text/csv");
  }

  let previewRows: BatchResponse["rows"] = [];
  if (result) {
    previewRows = result.rows.slice(0, PREVIEW_LIMIT);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Batch scoring"
        title="Batch CSV scoring"
        description="Upload a CSV of sessions to score every valid row with the live model. Malformed rows are reported individually instead of failing the whole batch."
        actions={<Badge tone="brand">POST /api/predict-batch</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Upload sessions"
            description="Drag and drop a CSV or browse for a file. The header must match the 17 raw input columns."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadSample}
                disabled={!schema}
                title={schema ? "Download a schema-derived sample CSV" : "Loading feature schema..."}
              >
                Download sample CSV
              </Button>
            }
          />
          <CardBody className="space-y-4">
            {fileError ? <InlineAlert tone="warning">{fileError}</InlineAlert> : null}

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void acceptFile(event.dataTransfer.files?.[0] ?? null);
              }}
              className={cn(
                "rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                dragging ? "border-indigo-400 bg-indigo-50" : "border-slate-300 bg-slate-50/60",
              )}
            >
              <label htmlFor="batch-file" className="cursor-pointer">
                <span
                  aria-hidden="true"
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-sm font-bold text-indigo-700"
                >
                  CSV
                </span>
                <span className="mt-3 block text-sm font-semibold text-slate-900">
                  Drag and drop a CSV here, or browse
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  Up to 5 MB and {MAX_CSV_DATA_ROWS.toLocaleString("en-US")} data rows. All 17
                  raw input columns are required.
                </span>
              </label>
              <input
                id="batch-file"
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(event) => void acceptFile(event.target.files?.[0] ?? null)}
              />
            </div>

            {validatingFile ? (
              <output aria-live="polite" className="flex items-center gap-2 text-sm text-slate-500">
                <Spinner className="h-4 w-4" />
                Checking CSV rows...
              </output>
            ) : null}

            {selectedFile ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{selectedFile.name}</p>
                  <p className="text-xs text-slate-500">{formatBytes(selectedFile.size)}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => acceptFile(null)}>
                  Remove
                </Button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleScore} disabled={!selectedFile || submitting || validatingFile}>
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4 border-white/40 border-t-white" />
                    Scoring...
                  </>
                ) : (
                  "Score CSV"
                )}
              </Button>
              <Button variant="secondary" onClick={clearAll} disabled={submitting}>
                Clear
              </Button>
            </div>

            {error ? <InlineAlert tone="danger" title="Batch scoring failed">{error}</InlineAlert> : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Batch requirements" description="Contract enforced by the FastAPI backend." />
          <CardBody className="space-y-4 text-sm text-slate-600">
            <ul className="space-y-2">
              <li>Maximum 5 MB per upload</li>
              <li>Maximum 5,000 data rows</li>
              <li>CSV header with all 17 raw input columns</li>
              <li>Invalid rows are rejected individually</li>
              <li>At least one valid row is required</li>
            </ul>
            <RequiredColumns
              schema={schema}
              loading={schemaQuery.loading}
              error={schemaQuery.error}
            />
          </CardBody>
        </Card>
      </div>

      {submitting ? <LoadingState label="Validating rows and scoring with the live model..." /> : null}

      {!submitting && !result ? (
        <EmptyState
          title="No scored file yet"
          message="Upload a CSV and choose Score CSV to see the predicted conversion summary, persona distribution, scored rows, and rejected-row report."
        />
      ) : null}

      {result ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Rows scored"
              value={formatInt(result.summary.rows_scored)}
              hint={`${formatInt(result.summary.rows_received)} received · ${formatInt(
                result.summary.rows_rejected,
              )} rejected`}
              tone="brand"
            />
            <StatCard
              label="Predicted buyers"
              value={formatInt(result.summary.predicted_buyers)}
              hint={`At threshold ${formatProbability(result.summary.threshold, 2)}`}
              tone="success"
            />
            <StatCard
              label="Predicted conversion rate"
              value={formatPct(result.summary.predicted_conversion_rate_pct, 2)}
              hint="Share of scored rows predicted to purchase"
              tone="info"
            />
            <StatCard
              label="Mean probability"
              value={formatProbability(result.summary.mean_purchase_probability, 2)}
              hint="Average purchase probability across scored rows"
              tone="warning"
            />
          </div>

          <Card>
            <CardHeader
              title="Predicted conversion summary"
              description="Outcome split and K-Means persona / likelihood band distributions from the scored rows."
            />
            <CardBody className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-1">
                <BatchOutcomeChart summary={result.summary} />
              </div>
              <div className="lg:col-span-2">
                <BatchBreakdownCharts summary={result.summary} />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Scored preview"
              description={`Showing ${formatInt(previewRows.length)} of ${formatInt(
                result.rows.length,
              )} scored rows.`}
              action={
                <Button variant="secondary" size="sm" onClick={handleExport}>
                  Export scored CSV
                </Button>
              }
            />
            <Table minWidth={720}>
              <THead>
                <Tr>
                  <Th>Row</Th>
                  <Th>Purchase probability</Th>
                  <Th>Prediction</Th>
                  <Th>Likelihood Band</Th>
                  <Th>Persona</Th>
                  <Th>Cluster</Th>
                </Tr>
              </THead>
              <TBody>
                {previewRows.map((row) => (
                  <Tr key={row.row}>
                    <Td className="font-medium text-slate-900">{row.row}</Td>
                    <Td className="font-mono text-xs text-slate-800">
                      {formatProbability(row.purchase_probability, 2)}
                    </Td>
                    <Td>
                      <Badge tone={row.will_purchase ? "success" : "neutral"}>
                        {row.will_purchase ? "Purchase" : "No purchase"}
                      </Badge>
                    </Td>
                    <Td>
                      <Badge tone={riskTone(row.risk_band)}>{row.risk_band}</Badge>
                    </Td>
                    <Td>{row.persona_name}</Td>
                    <Td>{row.cluster_id}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>

          {result.rejected_rows.length > 0 ? (
            <Card>
              <CardHeader
                title="Rejected rows"
                description="Rows that failed validation are listed here and were not scored."
                action={<Badge tone="danger">{result.rejected_rows.length} rejected</Badge>}
              />
              <Table minWidth={560}>
                <THead>
                  <Tr>
                    <Th className="w-24">Row</Th>
                    <Th>Validation errors</Th>
                  </Tr>
                </THead>
                <TBody>
                  {result.rejected_rows.map((row) => (
                    <Tr key={row.row}>
                      <Td className="font-medium text-slate-900">{row.row}</Td>
                      <Td>
                        <ul className="list-inside list-disc space-y-1 text-rose-700">
                          {row.errors.map((message) => (
                            <li key={message}>{message}</li>
                          ))}
                        </ul>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : (
            <InlineAlert tone="success" title="All rows validated">
              Every uploaded row passed validation and was scored.
            </InlineAlert>
          )}
        </div>
      ) : null}
    </div>
  );
}
