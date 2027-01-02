import { StatusBadge } from "@/components/status-badge";
import type { QueueState } from "@/lib/score-queue";

/** The sheet's save state as a coloured badge: green when every score is on the server. */
export function SaveStatus({ state }: { state: QueueState }) {
  if (state.status === "offline") return <StatusBadge tone="bad">Offline · {state.pending.length} waiting</StatusBadge>;
  if (state.status === "saving") return <StatusBadge tone="busy">Saving…</StatusBadge>;
  return <StatusBadge tone="ok">All saved</StatusBadge>;
}
