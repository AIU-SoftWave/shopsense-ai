"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS } from "@/lib/colors";
import { formatInt, formatPct } from "@/lib/format";
import type { GroupStat } from "@/lib/types";

import { ChartDataTable } from "./chart-data-table";

const palette = [CHART_COLORS.indigo, CHART_COLORS.emerald, CHART_COLORS.amber, "#06b6d4"];

export function VisitorTypeChart({ data }: { readonly data: readonly GroupStat[] }) {
  return (
    <>
      <div
        role="img"
        aria-label="Conversion rate by visitor type bar chart"
        className="h-80 w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis
              dataKey="group"
              tickLine={false}
              axisLine={{ stroke: CHART_COLORS.grid }}
              tickFormatter={(value: string) => value.replace(/_/g, " ")}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(value: number) => `${value}%`}
            />
            <Tooltip
              cursor={{ fill: "rgba(99, 102, 241, 0.06)" }}
              formatter={(value, name) => {
                const numeric = Number(value);
                if (name === "Conversion rate") {
                  return [`${numeric.toFixed(2)}%`, name];
                }
                return [formatInt(numeric), name];
              }}
              contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
            />
            <Bar
              dataKey="conversion_rate_pct"
              name="Conversion rate"
              radius={[6, 6, 0, 0]}
              maxBarSize={64}
              isAnimationActive={false}
            >
              {data.map((entry, index) => (
                <Cell key={entry.group} fill={palette[index % palette.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        caption="Conversion rate by visitor type data"
        rows={data}
        rowKey={(row) => row.group}
        columns={[
          { header: "Visitor type", cell: (row) => row.group.replace(/_/g, " ") },
          { header: "Sessions", cell: (row) => formatInt(row.sessions) },
          { header: "Conversion rate", cell: (row) => formatPct(row.conversion_rate_pct, 2) },
        ]}
      />
    </>
  );
}
