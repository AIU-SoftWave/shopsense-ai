"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS } from "@/lib/colors";
import { formatInt, formatPct } from "@/lib/format";
import type { GroupStat } from "@/lib/types";

import { ChartDataTable } from "./chart-data-table";

export function MonthlyConversionChart({ data }: { readonly data: readonly GroupStat[] }) {
  return (
    <>
      <div
        role="img"
        aria-label="Monthly sessions and conversion rate trend chart"
        className="h-80 w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis dataKey="group" tickLine={false} axisLine={{ stroke: CHART_COLORS.grid }} />
            <YAxis
              yAxisId="sessions"
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(value: number) => formatInt(value)}
            />
            <YAxis
              yAxisId="rate"
              orientation="right"
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(value: number) => `${value}%`}
            />
            <Tooltip
              formatter={(value, name) => {
                const numeric = Number(value);
                if (name === "Conversion rate") {
                  return [`${numeric.toFixed(1)}%`, name];
                }
                return [formatInt(numeric), name];
              }}
              contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar
              yAxisId="sessions"
              dataKey="sessions"
              name="Sessions"
              fill={CHART_COLORS.indigoLight}
              radius={[4, 4, 0, 0]}
              maxBarSize={44}
              isAnimationActive={false}
            />
            <Line
              yAxisId="rate"
              type="monotone"
              dataKey="conversion_rate_pct"
              name="Conversion rate"
              stroke={CHART_COLORS.indigo}
              strokeWidth={2.5}
              dot={{ r: 3, fill: CHART_COLORS.indigo, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        caption="Monthly sessions and conversion rate data"
        rows={data}
        rowKey={(row) => row.group}
        columns={[
          { header: "Month", cell: (row) => row.group },
          { header: "Sessions", cell: (row) => formatInt(row.sessions) },
          { header: "Conversion rate", cell: (row) => formatPct(row.conversion_rate_pct, 2) },
        ]}
      />
    </>
  );
}
