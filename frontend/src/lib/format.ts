const integerFormatter = new Intl.NumberFormat("en-US");

export function formatInt(value: number): string {
  return integerFormatter.format(Math.round(value));
}

export function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

export function formatProbability(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatMetric(value: number, digits = 3): string {
  return value.toFixed(digits);
}

export function formatDuration(seconds: number): string {
  if (seconds >= 120) {
    return `${Math.round(seconds)}s (${(seconds / 60).toFixed(1)} min)`;
  }
  return `${Math.round(seconds)}s`;
}

export function formatFeatureName(feature: string): string {
  return feature.replace(/_/g, " ");
}

export function formatSigned(value: number, digits = 3): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
