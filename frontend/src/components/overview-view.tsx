"use client";

import { getOverview, getSegments } from "@/lib/api";
import { formatInt, formatMetric, formatPct } from "@/lib/format";
import type { OverviewResponse, SegmentsResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { MonthlyConversionChart } from "./charts/monthly-conversion-chart";
import { VisitorTypeChart } from "./charts/visitor-type-chart";
import { Badge } from "./ui/badge";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { ErrorState, PageSkeleton } from "./ui/states";
import { StatCard } from "./ui/stat-card";
import { TBody, THead, Table, Td, Th, Tr } from "./ui/table";

interface OverviewData {
  overview: OverviewResponse;
  segments: SegmentsResponse;
}

async function loadOverview(): Promise<OverviewData> {
  const [overview, segments] = await Promise.all([getOverview(), getSegments()]);
  return { overview, segments };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function OverviewView() {
  const { data, loading, error, reload } = useApi<OverviewData>(loadOverview);

  if (loading) {
    return <PageSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Analytics"
          title="Overview dashboard"
          description="Live analytics served by the ShopSense FastAPI backend."
        />
        <ErrorState message={error ?? "No data returned."} onRetry={reload} />
      </div>
    );
  }

  const { overview, segments } = data;
  const kpis = overview.eda_summary.dataset_kpis;
  const winner = overview.metrics.winner;
  const heldout = winner.heldout_at_oof_threshold;
  const baseline = overview.metrics.baseline.heldout_at_default_threshold;
  const leaderboard = [...overview.metrics.cv_comparison].sort(
    (a, b) => b.cv_pr_auc_mean - a.cv_pr_auc_mean,
  );
  const bestBaseline = leaderboard[0];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analytics"
        title="Overview dashboard"
        description="Explore the purchase behavior dataset, the winning model's held-out performance, and K-Means visitor segments. Every number below is served live by the FastAPI backend."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Sessions analysed"
          value={formatInt(kpis.deduplicated_rows)}
          hint={`${formatInt(kpis.raw_rows)} raw · ${formatInt(kpis.exact_duplicates_removed)} duplicates removed`}
          tone="brand"
        />
        <StatCard
          label="Conversion rate"
          value={formatPct(kpis.deduplicated_conversion_rate_pct, 2)}
          hint={`Share of ${formatInt(kpis.deduplicated_rows)} deduplicated sessions`}
          tone="success"
        />
        <StatCard
          label="Best model PR-AUC"
          value={formatMetric(heldout.pr_auc, 3)}
          hint={`${winner.name} · F1 ${formatMetric(heldout.f1, 3)}`}
          tone="info"
        />
        <StatCard
          label="Visitor segments"
          value={segments.selected_k}
          hint={`${segments.train_clusters.length} K-Means personas`}
          tone="warning"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Monthly conversion trend"
            description="Session volume and conversion rate by month in the deduplicated dataset."
          />
          <CardBody>
            <MonthlyConversionChart data={overview.eda_summary.by_month} />
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Visitor type comparison"
            description="Conversion rate for returning, new, and other visitors."
          />
          <CardBody>
            <VisitorTypeChart data={overview.eda_summary.by_visitor_type} />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Model comparison"
          description="Held-out performance of the tuned winner versus the logistic regression baseline."
          action={<Badge tone="brand">Winner: {winner.name}</Badge>}
        />
        <Table minWidth={760}>
          <THead>
            <Tr>
              <Th>Model</Th>
              <Th>Threshold</Th>
              <Th>PR-AUC</Th>
              <Th>ROC-AUC</Th>
              <Th>Precision</Th>
              <Th>Recall</Th>
              <Th>F1</Th>
              <Th>Accuracy</Th>
            </Tr>
          </THead>
          <TBody>
            <Tr className="bg-indigo-50/40">
              <Td>
                <div className="flex flex-col">
                  <span className="font-semibold text-slate-900">{winner.name}</span>
                  <span className="text-xs text-indigo-600">Tuned winner · OOF threshold</span>
                </div>
              </Td>
              <Td>{formatMetric(heldout.threshold, 3)}</Td>
              <Td className="font-medium text-slate-900">{formatMetric(heldout.pr_auc)}</Td>
              <Td>{formatMetric(heldout.roc_auc)}</Td>
              <Td>{formatMetric(heldout.precision)}</Td>
              <Td>{formatMetric(heldout.recall)}</Td>
              <Td>{formatMetric(heldout.f1)}</Td>
              <Td>{formatMetric(heldout.accuracy)}</Td>
            </Tr>
            <Tr>
              <Td>
                <div className="flex flex-col">
                  <span className="font-semibold text-slate-900">
                    {overview.metrics.baseline.name}
                  </span>
                  <span className="text-xs text-slate-500">Baseline · default threshold</span>
                </div>
              </Td>
              <Td>{formatMetric(baseline.threshold, 3)}</Td>
              <Td className="font-medium text-slate-900">{formatMetric(baseline.pr_auc)}</Td>
              <Td>{formatMetric(baseline.roc_auc)}</Td>
              <Td>{formatMetric(baseline.precision)}</Td>
              <Td>{formatMetric(baseline.recall)}</Td>
              <Td>{formatMetric(baseline.f1)}</Td>
              <Td>{formatMetric(baseline.accuracy)}</Td>
            </Tr>
          </TBody>
        </Table>
      </Card>

      <Card>
        <CardHeader
          title="Baseline tuning grid"
          description="Mean 5-fold cross-validation scores for every baseline model and imbalance strategy. The tuned winner is compared separately in the model comparison table above."
        />
        <Table minWidth={720}>
          <THead>
            <Tr>
              <Th className="w-12">#</Th>
              <Th>Model</Th>
              <Th>Imbalance strategy</Th>
              <Th>CV PR-AUC</Th>
              <Th>CV ROC-AUC</Th>
              <Th>CV F1</Th>
            </Tr>
          </THead>
          <TBody>
            {leaderboard.map((row, index) => (
              <Tr key={`${row.model}-${row.strategy}`} className={index === 0 ? "bg-emerald-50/40" : undefined}>
                <Td>
                  {index === 0 ? <Badge tone="success">1</Badge> : <span className="text-slate-500">{index + 1}</span>}
                </Td>
                <Td className={index === 0 ? "font-semibold text-slate-900" : "text-slate-800"}>
                  {row.model}
                </Td>
                <Td>
                  <Badge tone={row.strategy === "raw" ? "neutral" : "info"}>{capitalize(row.strategy)}</Badge>
                </Td>
                <Td className="font-medium text-slate-900">
                  {formatMetric(row.cv_pr_auc_mean)} ± {formatMetric(row.cv_pr_auc_std)}
                </Td>
                <Td>{formatMetric(row.cv_roc_auc_mean)}</Td>
                <Td>{formatMetric(row.cv_f1_mean)}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          The tuned winner reaches CV PR-AUC{" "}
          <span className="font-semibold text-slate-700">
            {formatMetric(winner.cv_pr_auc, 4)}
          </span>
          {bestBaseline
            ? `, compared with ${formatMetric(bestBaseline.cv_pr_auc_mean, 4)} for the best baseline grid row above.`
            : "."}
        </p>
      </Card>
    </div>
  );
}
