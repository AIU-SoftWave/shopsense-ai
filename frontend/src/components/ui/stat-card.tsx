import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Card } from "./card";

export type StatTone = "brand" | "success" | "warning" | "info" | "neutral";

const toneClasses: Record<StatTone, string> = {
  brand: "from-indigo-500/10 to-indigo-500/0 text-indigo-700",
  success: "from-emerald-500/10 to-emerald-500/0 text-emerald-700",
  warning: "from-amber-500/10 to-amber-500/0 text-amber-700",
  info: "from-sky-500/10 to-sky-500/0 text-sky-700",
  neutral: "from-slate-500/10 to-slate-500/0 text-slate-700",
};

export function StatCard({
  label,
  value,
  hint,
  tone = "brand",
  icon,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: StatTone;
  readonly icon?: ReactNode;
}) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b",
          toneClasses[tone],
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          {hint ? <p className="mt-1 text-sm text-slate-500">{hint}</p> : null}
        </div>
        {icon ? (
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/70 text-lg shadow-sm ring-1 ring-slate-200"
          >
            {icon}
          </span>
        ) : null}
      </div>
    </Card>
  );
}
