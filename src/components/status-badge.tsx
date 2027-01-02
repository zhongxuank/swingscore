import type { ReactNode } from "react";

/** Shared look for save and progress statuses across the organiser and judging screens. */
export type StatusTone = "ok" | "busy" | "bad" | "idle";

const TONE: Record<StatusTone, { box: string; dot: string }> = {
  ok: { box: "bg-green-100 text-green-800 ring-1 ring-inset ring-green-300", dot: "bg-green-600" },
  busy: { box: "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300", dot: "bg-amber-500 animate-pulse" },
  bad: { box: "bg-red-600 text-white", dot: "bg-white" },
  idle: { box: "bg-gray-100 text-gray-700 ring-1 ring-inset ring-gray-300", dot: "bg-gray-400" }
};

export function StatusBadge({ tone, children, className = "", live = true }: { tone: StatusTone; children: ReactNode; className?: string; live?: boolean }) {
  const style = TONE[tone];
  return (
    <span
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${style.box} ${className}`}
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${style.dot}`} />
      {children}
    </span>
  );
}
