import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Button } from "./button";
import { Card } from "./card";

export function Spinner({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600",
        className,
      )}
    />
  );
}

export function LoadingState({ label = "Loading live data..." }: { readonly label?: string }) {
  return (
    <output
      aria-live="polite"
      className="flex items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-16 text-sm text-slate-600"
    >
      <Spinner />
      <span>{label}</span>
    </output>
  );
}

export function ErrorState({
  title = "Could not load data",
  message,
  onRetry,
}: {
  readonly title?: string;
  readonly message: string;
  readonly onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-6"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700"
        >
          !
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-rose-900">{title}</h2>
          <p className="mt-1 break-words text-sm text-rose-800">{message}</p>
          {onRetry ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onRetry}
              className="mt-4 border-rose-300 text-rose-800 hover:bg-rose-100"
            >
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  message,
  icon,
  action,
}: {
  readonly title: string;
  readonly message: ReactNode;
  readonly icon?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-14 text-center">
      {icon ? (
        <span
          aria-hidden="true"
          className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-xl"
        >
          {icon}
        </span>
      ) : null}
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-slate-500">{message}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div>
      <output aria-live="polite" className="sr-only">
        Loading live data...
      </output>
      <div className="space-y-6" aria-hidden="true">
        <div className="space-y-3">
          <div className="h-4 w-32 animate-pulse rounded bg-slate-200" />
          <div className="h-8 w-72 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-full max-w-xl animate-pulse rounded bg-slate-200" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={`session-skeleton-${index}`} className="h-32 animate-pulse bg-slate-100" />
          ))}
        </div>
        <Card className="h-80 animate-pulse bg-slate-100" />
      </div>
    </div>
  );
}

export function InlineAlert({
  tone = "danger",
  title,
  children,
}: {
  readonly tone?: "danger" | "warning" | "success" | "info";
  readonly title?: string;
  readonly children: ReactNode;
}) {
  const tones = {
    danger: "border-rose-200 bg-rose-50 text-rose-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    info: "border-sky-200 bg-sky-50 text-sky-800",
  } as const;

  const content = (
    <>
      {title ? <p className="font-semibold">{title}</p> : null}
      <div className={title ? "mt-1" : undefined}>{children}</div>
    </>
  );
  if (tone === "danger") {
    return (
      <div role="alert" className={cn("rounded-xl border px-4 py-3 text-sm", tones[tone])}>
        {content}
      </div>
    );
  }
  return (
    <output aria-live="polite" className={cn("block rounded-xl border px-4 py-3 text-sm", tones[tone])}>
      {content}
    </output>
  );
}
