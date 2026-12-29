import type { ReactNode } from "react";

/** Totals printed like a restaurant till slip, with a torn edge (see .docket in globals.css). */
export function Docket({ children, label, className = "" }: { children: ReactNode; label: string; className?: string }) {
  return (
    <section aria-label={label} className={`docket ${className}`}>
      <div className="docket-paper flex flex-col gap-2 px-4 font-mono text-sm tabular-nums">{children}</div>
    </section>
  );
}

/** One label and amount on a docket. The amount is already formatted. */
export function DocketLine({
  label,
  amount,
  total = false,
  tone = "default",
}: {
  label: ReactNode;
  amount: string;
  total?: boolean;
  tone?: "default" | "muted" | "warn";
}) {
  const color = tone === "warn" ? "text-warn" : tone === "muted" ? "text-ink-3" : total ? "text-ink" : "text-ink-2";
  return (
    <div className={`flex items-baseline justify-between gap-4 ${color} ${total ? "text-base font-medium" : ""}`}>
      <dt className="flex min-w-0 items-center gap-2 font-sans">{label}</dt>
      <dd>{amount}</dd>
    </div>
  );
}
