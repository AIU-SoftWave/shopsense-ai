"use client";

import { getSegments } from "@/lib/api";
import { clusterColor } from "@/lib/colors";
import { formatDuration, formatInt, formatMetric, formatPct, formatProbability } from "@/lib/format";
import type { ClusterProfile, SegmentsResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { PcaScatterChart } from "./charts/pca-scatter-chart";
import { Badge, type BadgeTone } from "./ui/badge";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { EmptyState, ErrorState, InlineAlert, PageSkeleton } from "./ui/states";
import { StatCard } from "./ui/stat-card";

function conversionTone(rate: number): BadgeTone {
  if (rate >= 20) {
    return "success";
  }
  if (rate >= 10) {
    return "warning";
  }
  return "danger";
}

function PersonaCard({ profile }: { readonly profile: ClusterProfile }) {
  const bounce = profile.feature_means.BounceRates ?? 0;
  const exit = profile.feature_means.ExitRates ?? 0;
  const duration = profile.feature_means.ProductRelated_Duration ?? 0;
  const color = clusterColor(profile.cluster_id);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            {profile.persona}
          </span>
        }
        description={`Cluster ${profile.cluster_id}`}
        action={<Badge tone={conversionTone(profile.conversion_rate_pct)}>{formatPct(profile.conversion_rate_pct, 2)}</Badge>}
      />
      <CardBody className="flex flex-1 flex-col">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Conversion rate</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {formatPct(profile.conversion_rate_pct, 2)}
            </p>
            <p className="text-xs text-slate-500">
              {formatInt(profile.buyers)} of {formatInt(profile.sessions)} sessions
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg bounce rate</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{formatProbability(bounce, 2)}</p>
            <p className="text-xs text-slate-500">Exit rate {formatProbability(exit, 2)}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg product duration</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-800">{formatDuration(duration)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg page values</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-800">
              {formatMetric(profile.feature_means.PageValues ?? 0, 2)}
            </dd>
          </div>
        </dl>

        <div className="mt-4">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, profile.conversion_rate_pct * 3)}%`,
                backgroundColor: color,
              }}
            />
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

export function SegmentsView() {
  const { data, loading, error, reload } = useApi<SegmentsResponse>(getSegments);

  if (loading) {
    return <PageSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Unsupervised learning"
          title="Visitor segments"
          description="K-Means personas projected onto a two-dimensional PCA space."
        />
        <ErrorState message={error ?? "No segment data returned."} onRetry={reload} />
      </div>
    );
  }

  const selectedSilhouette = data.selection_curve.find((point) => point.k === data.selected_k)?.silhouette;
  const totalSessions = data.train_clusters.reduce((sum, cluster) => sum + cluster.sessions, 0);
  const bestPersona = [...data.train_clusters].sort(
    (a, b) => b.conversion_rate_pct - a.conversion_rate_pct,
  )[0];
  const xVariance = (data.pca.explained_variance_ratio[0] ?? 0) * 100;
  const yVariance = (data.pca.explained_variance_ratio[1] ?? 0) * 100;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Unsupervised learning"
        title="Visitor segments"
        description="K-Means groups sessions by browsing behavior and projects them onto the first two principal components. Persona metrics below are computed from the real cluster profiles artifact."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Segments (k)" value={data.selected_k} hint="Selected by silhouette score" tone="brand" />
        <StatCard
          label="Sessions clustered"
          value={formatInt(totalSessions)}
          hint="Training split sessions"
          tone="info"
        />
        <StatCard
          label="Highest-converting persona"
          value={bestPersona ? formatPct(bestPersona.conversion_rate_pct, 2) : "—"}
          hint={bestPersona?.persona ?? "No personas available"}
          tone="success"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="PCA cluster scatter"
            description={`${formatInt(data.pca.sample_points.length)} sampled sessions. Each dot is a real session colored by its K-Means segment.`}
          />
          <CardBody>
            {data.pca.sample_points.length > 0 ? (
              <PcaScatterChart pca={data.pca} />
            ) : (
              <EmptyState
                title="No PCA points available"
                message="The cluster profiles artifact does not contain PCA sample points."
              />
            )}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Segmentation inputs" description="Behavioral features used by K-Means." />
            <CardBody>
              <div className="flex flex-wrap gap-2">
                {data.behavioral_features.map((feature) => (
                  <Badge key={feature} tone="neutral">
                    {feature.replace(/_/g, " ")}
                  </Badge>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Model selection" description="Variance captured and cluster quality." />
            <CardBody>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">PC1 variance</dt>
                  <dd className="font-semibold text-slate-900">{formatPct(xVariance, 2)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">PC2 variance</dt>
                  <dd className="font-semibold text-slate-900">{formatPct(yVariance, 2)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Selected k</dt>
                  <dd className="font-semibold text-slate-900">{data.selected_k}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Silhouette (k={data.selected_k})</dt>
                  <dd className="font-semibold text-slate-900">
                    {selectedSilhouette !== undefined ? formatMetric(selectedSilhouette, 3) : "—"}
                  </dd>
                </div>
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.train_clusters.map((profile) => (
          <PersonaCard key={profile.cluster_id} profile={profile} />
        ))}
      </div>

      {data.train_clusters.length === 0 ? (
        <EmptyState
          title="No persona profiles available"
          message="The segments endpoint returned no cluster profiles."
        />
      ) : null}

      <InlineAlert tone="warning" title="Interpretation note">
        {data.retrospective_disclosure}
      </InlineAlert>
    </div>
  );
}
