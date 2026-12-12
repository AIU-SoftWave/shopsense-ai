"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { backendWarmup, getHealth } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useApi } from "@/lib/use-api";
import { Badge } from "./ui/badge";

interface NavItem {
  href: string;
  label: string;
  soon?: boolean;
}

const navItems: NavItem[] = [
  { href: "/", label: "Overview" },
  { href: "/segments", label: "Segments" },
  { href: "/predict", label: "Predictor" },
  { href: "/batch", label: "Batch CSV" },
  { href: "/what-if", label: "What-If" },
  { href: "/assistant", label: "Assistant" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function ApiStatus() {
  const { data, loading, error, reload } = useApi(getHealth);
  const requestInFlight = useRef(true);

  useEffect(() => {
    if (!loading) {
      requestInFlight.current = false;
    }
  }, [loading]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (requestInFlight.current) {
        return;
      }
      requestInFlight.current = true;
      reload();
    }, 30_000);

    return () => window.clearInterval(intervalId);
  }, [reload]);

  let label = "API online";
  let dot = "bg-emerald-500";
  let tone: "neutral" | "danger" | "warning" | "success" = "success";

  if (loading) {
    label = "Checking API";
    dot = "bg-slate-400";
    tone = "neutral";
  } else if (error || !data) {
    label = "API offline";
    dot = "bg-rose-500";
    tone = "danger";
  } else if (data.status === "degraded") {
    label = "API degraded";
    dot = "bg-amber-500";
    tone = "warning";
  }

  return (
    <>
      <Badge tone={tone} className="hidden sm:inline-flex">
        <SpanDot className={dot} />
        {label}
      </Badge>
      <output aria-live="polite" className="sr-only">
        {label}
      </output>
    </>
  );
}

function WakeUpBanner() {
  const state = useSyncExternalStore(
    backendWarmup.subscribe,
    backendWarmup.getState,
    () => "idle" as const,
  );
  if (state !== "waking") {
    return null;
  }
  return (
    <output
      aria-live="polite"
      className="block border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-800"
    >
      Waking up the ML server. It sleeps when idle on free hosting, so the first load can take
      30–60 seconds. Thanks for waiting!
    </output>
  );
}

function SpanDot({ className }: { readonly className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("h-1.5 w-1.5 rounded-full", className)}
    />
  );
}

export function AppShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-full flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-sm font-bold text-white shadow-sm"
            >
              S
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-slate-900">
                ShopSense AI
              </span>
              <span className="hidden text-xs text-slate-500 sm:block">
                Purchase intelligence
              </span>
            </span>
          </Link>

          <nav aria-label="Primary" className="ml-auto min-w-0">
            <ul className="flex items-center gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href} className="shrink-0">
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600",
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      {item.label}
                      {item.soon ? (
                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                          Soon
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <ApiStatus />
        </div>
      </header>

      <WakeUpBanner />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>ShopSense AI · Data Mining (AIE323) · Alamein International University</p>
          <p>Live predictions served by the FastAPI ML backend.</p>
        </div>
      </footer>
    </div>
  );
}
