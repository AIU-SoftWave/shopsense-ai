import Link from "next/link";

import { Badge } from "./ui/badge";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";

export function PlaceholderView({
  eyebrow,
  title,
  description,
  issue,
  features,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly issue: string;
  readonly features: readonly string[];
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={<Badge tone="warning">Coming soon</Badge>}
      />

      <Card>
        <CardHeader
          title="Planned for a follow-up issue"
          description={`This route is reserved for ${issue} and is intentionally not implemented yet.`}
        />
        <CardBody className="space-y-4">
          <ul className="space-y-2 text-sm text-slate-600">
            {features.map((feature) => (
              <li key={feature} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-slate-100 pt-4">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500"
            >
              Back to overview
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
