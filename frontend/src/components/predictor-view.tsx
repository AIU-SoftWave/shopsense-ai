"use client";

import { getOverview } from "@/lib/api";
import type { OverviewResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { PageHeader } from "./ui/page-header";
import { ErrorState, PageSkeleton } from "./ui/states";
import { PredictorForm } from "./predictor-form";

export function PredictorView() {
  const { data, loading, error, reload } = useApi<OverviewResponse>(getOverview);

  if (loading) {
    return <PageSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Live inference"
          title="Live session predictor"
          description="Score a single browsing session with the trained classifier, K-Means personas, and SHAP explanations."
        />
        <ErrorState message={error ?? "No feature schema returned."} onRetry={reload} />
      </div>
    );
  }

  return <PredictorForm schema={data.feature_schema} />;
}
