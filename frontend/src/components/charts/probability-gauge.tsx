"use client";

import { RISK_COLORS } from "@/lib/colors";
import { formatProbability } from "@/lib/format";
import type { RiskBand } from "@/lib/types";

const CENTER_X = 110;
const CENTER_Y = 115;
const RADIUS = 90;

function pointAt(fraction: number, radius = RADIUS) {
  const angle = Math.PI - fraction * Math.PI;
  return {
    x: CENTER_X + radius * Math.cos(angle),
    y: CENTER_Y - radius * Math.sin(angle),
  };
}

export function ProbabilityGauge({
  probability,
  threshold,
  riskBand,
}: {
  readonly probability: number;
  readonly threshold: number;
  readonly riskBand: RiskBand;
}) {
  const clamped = Math.min(1, Math.max(0, probability));
  const percent = clamped * 100;
  const thresholdFraction = Math.min(1, Math.max(0, threshold));
  const color = RISK_COLORS[riskBand] ?? RISK_COLORS.Low;
  const arc = "M 20 115 A 90 90 0 0 1 200 115";
  const tickStart = pointAt(thresholdFraction, RADIUS - 12);
  const tickEnd = pointAt(thresholdFraction, RADIUS + 8);

  return (
    <div
      role="img"
      aria-label={`Purchase probability ${formatProbability(
        clamped,
      )} with ${riskBand.toLowerCase()} purchase likelihood. Decision threshold ${formatProbability(
        thresholdFraction,
      )}.`}
      className="mx-auto w-full max-w-sm"
    >
      <svg viewBox="0 0 220 140" className="w-full" aria-hidden="true">
        <path
          d={arc}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={18}
          strokeLinecap="round"
          pathLength={100}
        />
        <path
          d={arc}
          fill="none"
          stroke={color}
          strokeWidth={18}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${percent} 100`}
        />
        <line
          x1={tickStart.x}
          y1={tickStart.y}
          x2={tickEnd.x}
          y2={tickEnd.y}
          stroke="#334155"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <text
          x={CENTER_X}
          y={92}
          textAnchor="middle"
          className="fill-slate-900"
          style={{ fontSize: 34, fontWeight: 700 }}
        >
          {percent.toFixed(1)}%
        </text>
        <text
          x={CENTER_X}
          y={113}
          textAnchor="middle"
          className="fill-slate-500"
          style={{ fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase" }}
        >
          Purchase probability
        </text>
      </svg>
      <p className="mt-1 text-center text-xs text-slate-500">
        Decision threshold at {formatProbability(thresholdFraction)}
      </p>
    </div>
  );
}
