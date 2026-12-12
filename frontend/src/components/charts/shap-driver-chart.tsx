"use client";

import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS } from "@/lib/colors";
import { formatFeatureName, formatSigned } from "@/lib/format";
import type { ShapDriver } from "@/lib/types";

import { ChartDataTable } from "./chart-data-table";

export function ShapDriverChart({ drivers }: { readonly drivers: readonly ShapDriver[] }) {
  const height = Math.max(220, drivers.length * 46 + 40);

  return (
    <>
      <div
        role="img"
        aria-label="SHAP feature contribution bar chart"
        style={{ height }}
        className="w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={drivers}
            layout="vertical"
            margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
          >
            <XAxis type="number" tickLine={false} axisLine={false} />
            <YAxis
              type="category"
              dataKey="feature"
              width={150}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: string) => formatFeatureName(value)}
            />
            <Tooltip
              formatter={(value) => {
                const numeric = Number(value);
                return [
                  `${formatSigned(numeric, 4)} (${
                    numeric >= 0 ? "increases" : "decreases"
                  } purchase likelihood)`,
                  "SHAP value",
                ];
              }}
              contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
            />
            <ReferenceLine x={0} stroke="#94a3b8" />
            <Bar dataKey="shap_value" name="SHAP value" radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {drivers.map((driver) => (
                <Cell
                  key={driver.feature}
                  fill={driver.shap_value >= 0 ? CHART_COLORS.emerald : CHART_COLORS.rose}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        caption="SHAP feature contribution data"
        rows={drivers}
        rowKey={(row) => row.feature}
        columns={[
          { header: "Feature", cell: (row) => formatFeatureName(row.feature) },
          { header: "SHAP value", cell: (row) => formatSigned(row.shap_value, 4) },
          {
            header: "Effect",
            cell: (row) =>
              row.shap_value >= 0
                ? "Increases purchase likelihood"
                : "Decreases purchase likelihood",
          },
        ]}
      />
    </>
  );
}
