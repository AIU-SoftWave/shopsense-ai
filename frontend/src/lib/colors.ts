export const CLUSTER_COLORS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#06b6d4",
  "#f43f5e",
  "#8b5cf6",
];

export function clusterColor(clusterId: number): string {
  const index = ((clusterId % CLUSTER_COLORS.length) + CLUSTER_COLORS.length) % CLUSTER_COLORS.length;
  return CLUSTER_COLORS[index];
}

export const RISK_COLORS: Record<string, string> = {
  High: "#10b981",
  Medium: "#f59e0b",
  Low: "#f43f5e",
};

export const CHART_COLORS = {
  indigo: "#4f46e5",
  indigoLight: "#c7d2fe",
  emerald: "#10b981",
  rose: "#f43f5e",
  amber: "#f59e0b",
  slate: "#64748b",
  grid: "#e2e8f0",
};
