import { StatusBadge } from "./status-badge";
import type { SaveState } from "./use-autosave";

/** The shared save status: green when saved, amber while saving, red while a save keeps failing. */
export function SaveBadge({ state, savedText = "Saved" }: { state: SaveState; savedText?: string }) {
  if (state === "saving" || state === "dirty") return <StatusBadge tone="busy">Saving…</StatusBadge>;
  if (state === "error") return <StatusBadge tone="bad">Not saved · retrying</StatusBadge>;
  return <StatusBadge tone="ok">{savedText}</StatusBadge>;
}
