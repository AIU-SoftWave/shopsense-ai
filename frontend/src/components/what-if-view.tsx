"use client";

import { getOverview } from "@/lib/api";
import type { OverviewResponse } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { PageHeader } from "./ui/page-header";
import { ErrorState, PageSkeleton } from "./ui/states";
import { WhatIfSimulator } from "./what-if-simulator";

export function WhatIfView() {
  const { data, loading, error, reload } = useApi<OverviewResponse>(getOverview);

  if (loading) {
    return <PageSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Bonus task 2"
          title="What-If simulator"
          description="Compare a baseline session against a modified session with the real ML pipeline."
        />
        <ErrorState message={error ?? "No feature schema returned."} onRetry={reload} />
      </div>
    );
  }

  return <WhatIfSimulator schema={data.feature_schema} />;
}
