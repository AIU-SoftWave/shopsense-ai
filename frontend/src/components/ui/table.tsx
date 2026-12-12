import type { ReactNode, ThHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

export function Table({
  children,
  minWidth = 640,
  className,
}: {
  readonly children: ReactNode;
  readonly minWidth?: number;
  readonly className?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table
        className={cn("w-full border-collapse text-left text-sm", className)}
        style={{ minWidth }}
      >
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { readonly children: ReactNode }) {
  return (
    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </thead>
  );
}

export function TBody({ children }: { readonly children: ReactNode }) {
  return <tbody className="divide-y divide-slate-100">{children}</tbody>;
}

export function Tr({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <tr className={className}>{children}</tr>;
}

export function Th({
  children,
  className,
  scope = "col",
  ...props
}: ThHTMLAttributes<HTMLTableCellElement> & { readonly children: ReactNode }) {
  return (
    <th scope={scope} className={cn("whitespace-nowrap px-4 py-3 font-semibold", className)} {...props}>
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <td className={cn("px-4 py-3 text-slate-700", className)}>{children}</td>;
}
