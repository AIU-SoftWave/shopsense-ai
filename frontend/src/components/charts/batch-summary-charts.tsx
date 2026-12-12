"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS, RISK_COLORS, clusterColor } from "@/lib/colors";
import { formatInt, formatPct, stripParentheticalSuffix } from "@/lib/format";
import type { BatchSummary } from "@/lib/types";

import { ChartDataTable } from "./chart-data-table";

function clusterIdFromPersona(personaName: string, fallback: number): number {
  const match = /\(C(\d+)\)/.exec(personaName);
  return match ? Number.parseInt(match[1], 10) : fallback;
}

export function BatchOutcomeChart({ summary }: { readonly summary: BatchSummary }) {
  const notBuyers = Math.max(summary.rows_scored - summary.predicted_buyers, 0);
  const data = [
    { name: "Predicted buyers", value: summary.predicted_buyers, color: CHART_COLORS.emerald },
    { name: "Not predicted", value: notBuyers, color: "#cbd5e1" },
  ];

  return (
    <>
      <div
        role="img"
        aria-label="Predicted buyers versus non-buyers donut chart"
        className="h-64 w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={2}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => [formatInt(Number(value)), "Sessions"]}
              contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
          </PieChart>
        </ResponsiveContainer>
        <p className="-mt-2 text-center text-xs text-slate-500">
          Predicted conversion rate: {formatPct(summary.predicted_conversion_rate_pct, 2)}
        </p>
      </div>
      <ChartDataTable
        caption="Predicted buyers versus non-buyers data"
        rows={data}
        rowKey={(row) => row.name}
        columns={[
          { header: "Outcome", cell: (row) => row.name },
          { header: "Sessions", cell: (row) => formatInt(row.value) },
        ]}
      />
    </>
  );
}

export function BatchBreakdownCharts({ summary }: { readonly summary: BatchSummary }) {
  const personaData = Object.entries(summary.persona_counts).map(([name, value]) => ({
    name,
    value,
  }));
  const riskData = Object.keys(RISK_COLORS).map((band) => ({
    name: band,
    value: summary.risk_band_counts[band] ?? 0,
    color: RISK_COLORS[band],
  }));

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Persona distribution</h3>
        <div
          role="img"
          aria-label="Predicted persona distribution bar chart"
          className="h-56 w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={personaData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
              <XAxis
                dataKey="name"
                tickLine={false}
                axisLine={false}
                tickFormatter={stripParentheticalSuffix}
              />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
              <Tooltip
                formatter={(value) => [formatInt(Number(value)), "Sessions"]}
                contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
              />
            <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {personaData.map((entry, index) => (
                <Cell
                  key={entry.name}
                  fill={clusterColor(clusterIdFromPersona(entry.name, index))}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption="Predicted persona distribution data"
          rows={personaData}
          rowKey={(row) => row.name}
          columns={[
            { header: "Persona", cell: (row) => row.name },
            { header: "Sessions", cell: (row) => formatInt(row.value) },
          ]}
        />
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Likelihood band distribution</h3>
        <div
          role="img"
          aria-label="Predicted likelihood band distribution bar chart"
          className="h-56 w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={riskData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
              <Tooltip
                formatter={(value) => [formatInt(Number(value)), "Sessions"]}
                contentStyle={{ borderRadius: 12, borderColor: CHART_COLORS.grid, fontSize: 12 }}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {riskData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption="Predicted likelihood band distribution data"
          rows={riskData}
          rowKey={(row) => row.name}
          columns={[
            { header: "Likelihood band", cell: (row) => row.name },
            { header: "Sessions", cell: (row) => formatInt(row.value) },
          ]}
        />
      </div>
    </div>
  );
}
