"use client";

import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { clusterColor } from "@/lib/colors";
import { formatInt } from "@/lib/format";
import type { PcaInfo, PcaPoint } from "@/lib/types";

import { ChartDataTable } from "./chart-data-table";

interface PcaTooltipPayload {
  readonly payload: PcaPoint;
}

function PcaTooltip({
  active,
  payload,
}: {
  readonly active?: boolean;
  readonly payload?: readonly PcaTooltipPayload[];
}) {
  if (!active || !payload?.length) {
    return null;
  }
  const point = payload[0]?.payload;
  if (!point) {
    return null;
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-slate-900">{point.persona}</p>
      <p className="mt-1 text-slate-600">
        PC1 {point.pc1.toFixed(3)} · PC2 {point.pc2.toFixed(3)}
      </p>
      <p className="text-slate-600">
        {point.revenue === 1 ? "Converted session" : "Non-converting session"}
      </p>
    </div>
  );
}

export function PcaScatterChart({ pca }: { readonly pca: PcaInfo }) {
  const byCluster = new Map<number, { persona: string; points: PcaPoint[] }>();
  for (const point of pca.sample_points) {
    const entry = byCluster.get(point.cluster_id);
    if (entry) {
      entry.points.push(point);
    } else {
      byCluster.set(point.cluster_id, { persona: point.persona, points: [point] });
    }
  }

  const series = Array.from(byCluster.entries()).sort(([a], [b]) => a - b);
  const xVariance = (pca.explained_variance_ratio[0] ?? 0) * 100;
  const yVariance = (pca.explained_variance_ratio[1] ?? 0) * 100;

  const clusterSummary = series.map(([clusterId, group]) => {
    let pc1Min = Infinity;
    let pc1Max = -Infinity;
    let pc2Min = Infinity;
    let pc2Max = -Infinity;
    for (const point of group.points) {
      pc1Min = Math.min(pc1Min, point.pc1);
      pc1Max = Math.max(pc1Max, point.pc1);
      pc2Min = Math.min(pc2Min, point.pc2);
      pc2Max = Math.max(pc2Max, point.pc2);
    }
    return {
      clusterId,
      persona: group.persona,
      count: group.points.length,
      pc1: `${pc1Min.toFixed(2)} to ${pc1Max.toFixed(2)}`,
      pc2: `${pc2Min.toFixed(2)} to ${pc2Max.toFixed(2)}`,
    };
  });

  return (
    <>
      <div
        role="img"
        aria-label="PCA scatter plot of visitor segments"
        className="h-[420px] w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 16, bottom: 28, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              type="number"
              dataKey="pc1"
              name="PC1"
              tickLine={false}
              axisLine={{ stroke: "#e2e8f0" }}
              label={{
                value: `PC1 (${xVariance.toFixed(1)}% variance)`,
                position: "insideBottom",
                offset: -16,
                fill: "#64748b",
                fontSize: 12,
              }}
            />
            <YAxis
              type="number"
              dataKey="pc2"
              name="PC2"
              width={52}
              tickLine={false}
              axisLine={false}
              label={{
                value: `PC2 (${yVariance.toFixed(1)}%)`,
                angle: -90,
                position: "insideLeft",
                fill: "#64748b",
                fontSize: 12,
              }}
            />
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                return (
                  <PcaTooltip
                    active={active}
                    payload={payload as readonly PcaTooltipPayload[] | undefined}
                  />
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map(([clusterId, group]) => (
              <Scatter
                key={clusterId}
                name={group.persona}
                data={group.points}
                fill={clusterColor(clusterId)}
                fillOpacity={0.65}
                isAnimationActive={false}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        caption="PCA scatter plot summary by visitor segment"
        rows={clusterSummary}
        rowKey={(row) => row.clusterId}
        columns={[
          { header: "Persona", cell: (row) => row.persona },
          { header: "Cluster", cell: (row) => row.clusterId },
          { header: "Sample points", cell: (row) => formatInt(row.count) },
          { header: "PC1 range", cell: (row) => row.pc1 },
          { header: "PC2 range", cell: (row) => row.pc2 },
        ]}
      />
    </>
  );
}
