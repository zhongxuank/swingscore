import { deriveMarks, type MarkStatus } from "@/core/callback";
import { MAX_SCORE } from "@/core/score";
import type { AccessView } from "@/data/access";
import type { DancerRole } from "@/data/types";

/** Where a tap at `x` pixels on a row `width` pixels wide lands, in whole tenths (0 to 1000). */
export function tapToTenths(x: number, width: number): number {
  if (width <= 0) return 0;
  const fraction = Math.min(Math.max(x / width, 0), 1);
  return Math.round(fraction * MAX_SCORE);
}

/** Pixels of horizontal drag per 0.1 while fine-adjusting a score after a long press. */
export const PX_PER_TENTH = 6;

/** A score fine-adjusted from `start` after dragging `dx` pixels sideways, clamped to 0 to 1000 tenths. */
export function adjustTenths(start: number, dx: number): number {
  return Math.min(Math.max(start + Math.round(dx / PX_PER_TENTH), 0), MAX_SCORE);
}

export type SheetSort = "bib" | "score";

/** Compares bibs (or couple numbers as text) in natural number order. */
export const byBib = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * Sorts rows by bib, or by score with the highest first and unscored rows at the bottom in bib order.
 * Rows flagged `last` (redancers) always come after the others. Returns a new array.
 */
export function sortRows<T>(
  items: T[],
  sort: SheetSort,
  get: { key: (item: T) => string; score: (item: T) => number | undefined; last?: (item: T) => boolean }
): T[] {
  return [...items].sort((a, b) => {
    const lastA = get.last?.(a) ? 1 : 0;
    const lastB = get.last?.(b) ? 1 : 0;
    if (lastA !== lastB) return lastA - lastB;
    if (sort === "score") {
      const sa = get.score(a);
      const sb = get.score(b);
      if (sa !== undefined && sb !== undefined && sa !== sb) return sb - sa;
      if (sa !== undefined && sb === undefined) return -1;
      if (sa === undefined && sb !== undefined) return 1;
    }
    return byBib(get.key(a), get.key(b));
  });
}

export type ListMode = "all" | "ranked" | "todo" | "conflicts";

/**
 * The rows a list mode shows. All: bib order. Ranked: highest score first, unscored last. To do: unscored only.
 * Conflicts: only rows in a tie. Rows flagged `last` (redancers) come last and never count as to do or in conflict.
 */
export function listRows<T>(
  items: T[],
  mode: ListMode,
  get: { key: (item: T) => string; score: (item: T) => number | undefined; last?: (item: T) => boolean; tied: (item: T) => boolean }
): T[] {
  const kept = items.filter((item) => {
    if (mode === "todo") return !get.last?.(item) && get.score(item) === undefined;
    if (mode === "conflicts") return !get.last?.(item) && get.tied(item);
    return true;
  });
  return sortRows(kept, mode === "ranked" ? "score" : "bib", get);
}

export interface SheetRow {
  competitorId: string;
  bib: string;
  heatNumber: number;
  /** Shown in this heat to fill the floor. Scored in their own heat, not here. */
  redancer: boolean;
}

export interface RoleSheet {
  role: DancerRole;
  heats: Array<{ number: number; rows: SheetRow[] }>;
  /** Every dancer to score once, in bib order, with their own heat. */
  dancers: SheetRow[];
}

/** Builds the sheet for one role from what the link loaded. */
export function buildRoleSheet(view: AccessView, role: DancerRole): RoleSheet {
  const bibs = new Map(view.competitors.map((c) => [c.id, c.bib]));
  const slots = view.heats
    .filter((slot) => slot.role === role && bibs.has(slot.competitorId))
    .sort((a, b) => a.heatNumber - b.heatNumber || a.slot - b.slot);
  const heatNumbers = [...new Set(slots.map((slot) => slot.heatNumber))];
  const heats = heatNumbers.map((number) => ({
    number,
    rows: slots
      .filter((slot) => slot.heatNumber === number)
      .map((slot) => ({ competitorId: slot.competitorId, bib: bibs.get(slot.competitorId)!, heatNumber: number, redancer: slot.redancer }))
  }));
  const dancers = heats
    .flatMap((heat) => heat.rows)
    .filter((row) => !row.redancer)
    .sort((a, b) => byBib(a.bib, b.bib));
  return { role, heats, dancers };
}

export interface SheetMarks {
  status: Map<string, MarkStatus>;
  /** Bibs with equal scores across a Yes, Alternate or No boundary. */
  boundaryTies: string[][];
  /** Bibs with any equal scores. Only matters on the chief judge's sheet. */
  equalScores: string[][];
}

/** Colours and ties for the current scores, using the Yes and Alternate counts the chief judge set. */
export function sheetMarks(sheet: RoleSheet, scores: Map<string, number>, yesCount: number | null, altCount: number | null): SheetMarks {
  const scored = Object.fromEntries(sheet.dancers.filter((d) => scores.has(d.competitorId)).map((d) => [d.competitorId, scores.get(d.competitorId)!]));
  const bibOf = new Map(sheet.dancers.map((d) => [d.competitorId, d.bib]));
  const groups = new Map<number, string[]>();
  for (const [id, tenths] of Object.entries(scored)) groups.set(tenths, [...(groups.get(tenths) ?? []), bibOf.get(id)!]);
  const equalScores = [...groups.values()].filter((group) => group.length > 1).map((group) => group.sort(byBib));

  if (yesCount === null || altCount === null) return { status: new Map(), boundaryTies: [], equalScores };
  const { marks, ties } = deriveMarks(scored, yesCount, altCount);
  return {
    status: new Map(marks.map((mark) => [mark.entryId, mark.status])),
    boundaryTies: ties.map((tie) => tie.entryIds.map((id) => bibOf.get(id)!).sort(byBib)),
    equalScores
  };
}

/** Why the sheet cannot be submitted yet. Empty when it can. */
export function submitProblems(sheet: RoleSheet, scores: Map<string, number>, marks: SheetMarks, isChief: boolean): string[] {
  const problems: string[] = [];
  if (sheet.dancers.length === 0) problems.push("There are no dancers to score yet.");
  const missing = sheet.dancers.filter((d) => !scores.has(d.competitorId)).length;
  if (missing > 0) problems.push(`${missing} ${missing === 1 ? "dancer still needs" : "dancers still need"} a score.`);
  if (isChief) {
    for (const group of marks.equalScores) problems.push(`Chief judge scores cannot tie: ${group.join(", ")}.`);
  } else {
    for (const group of marks.boundaryTies) problems.push(`Equal scores across a callback boundary: ${group.join(", ")}.`);
  }
  return problems;
}
