"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function GlobalError({
  error,
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl py-10">
      <Card className="space-y-4 p-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-rose-600">
          Something went wrong
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          This page could not be loaded
        </h1>
        <p className="text-sm text-slate-600">
          An unexpected error interrupted the dashboard. Try again, or return to the overview
          while the issue is investigated.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={reset}>Try again</Button>
          <Button variant="secondary" onClick={() => router.push("/")}>
            Go to overview
          </Button>
        </div>
      </Card>
    </div>
  );
}
