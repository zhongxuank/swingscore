"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { MAX_SCORE } from "@/core/score";
import { useAccessStore } from "@/components/use-access";
import type { AccessView } from "@/data/access";
import type { PendingScore } from "@/lib/score-queue";
import { listRows, type ListMode } from "@/lib/judge-sheet";
import { ListModeBar, ListModeSegs, NamesToggle, SheetTitle, SubmitButton, useCompact, useHideOnScroll, useShowNames } from "./sheet-controls";
import { HomeScreenHint } from "./home-screen-hint";
import { ScoreTrack } from "./score-track";
import { SaveStatus } from "./save-status";
import { useScoreQueue } from "./use-score-queue";

const ordinal = (n: number) => {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

/** A final judge's sheet: one row per couple, every score different, then submit. */
export function FinalSheet({ token, view, onReload, tabs }: { token: string; view: AccessView; onReload: () => Promise<void>; tabs?: ReactNode }) {
  const access = useAccessStore();
  const [scores, setScores] = useState<Map<string, number>>(() => new Map(view.finalScores.map((s) => [s.coupleId, s.tenths])));
  const [submitted, setSubmitted] = useState(view.finalSubmitted);
  const [listMode, setListMode] = useState<ListMode>("all");
  const [names, setNames] = useShowNames();
  const [confirming, setConfirming] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastChange = useRef(0);
  const compact = useCompact();
  const hidden = useHideOnScroll();

  const send = useCallback(
    (change: PendingScore) => access.saveFinalScore(token, change.competitorId, change.tenths, change.changedAt),
    [access, token]
  );
  const { state: queueState, enqueue } = useScoreQueue(token, "final", send, setScores);

  const people = useMemo(() => new Map(view.competitors.map((c) => [c.id, c])), [view.competitors]);
  const locked = submitted || view.round.status === "complete";

  const ranks = new Map([...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id], index) => [id, index + 1]));
  const counts = new Map<number, number>();
  for (const value of scores.values()) counts.set(value, (counts.get(value) ?? 0) + 1);
  const bibsOf = (couple: AccessView["couples"][number]) => `${people.get(couple.leaderId)?.bib ?? "?"} / ${people.get(couple.followerId)?.bib ?? "?"}`;
  const equalCouples = view.couples.filter((c) => (counts.get(scores.get(c.id) ?? -1) ?? 0) > 1);
  const equal = equalCouples.map((c) => c.number);
  const missing = view.couples.filter((c) => !scores.has(c.id)).length;
  const problem =
    view.couples.length === 0
      ? "The couples are not set yet."
      : missing > 0
        ? `${missing} ${missing === 1 ? "couple still needs" : "couples still need"} a score.`
        : equal.length > 0
          ? `Couples ${equalCouples.map(bibsOf).join(", ")} have the same score. Every couple needs a different score.`
          : null;

  function setScore(coupleId: string, tenths: number | null) {
    if (locked) return;
    const now = Math.max(Date.now(), lastChange.current + 1);
    lastChange.current = now;
    const value = tenths === null ? null : Math.min(Math.max(tenths, 0), MAX_SCORE);
    setScores((current) => {
      const next = new Map(current);
      if (value === null) next.delete(coupleId);
      else next.set(coupleId, value);
      return next;
    });
    setConfirming(false);
    enqueue({ competitorId: coupleId, tenths: value, changedAt: new Date(now).toISOString() });
  }

  async function onSubmit() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setSubmitError(null);
    if (queueState.pending.length > 0) {
      setSubmitError("Some scores are still saving. Submit again once the status shows All saved.");
      return;
    }
    try {
      await access.submitFinalSheet(token);
      setSubmitted(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not submit.");
    }
  }


  return (
    <main className={`flex min-h-[100dvh] flex-col ${compact ? "pb-2" : "pb-16"}`}>
      <div className={`sticky top-0 z-10 space-y-1.5 border-b border-gray-200 bg-white px-2 py-1.5 transition-transform duration-200 ${hidden ? "-translate-y-full" : ""}`}>
        <div className="flex items-center gap-2">
          {tabs}
          <SheetTitle name={view.judge?.name} isChief={view.judge?.isChief} detail={`Final · ${view.contest.name}`} />
          <NamesToggle names={names} onChange={setNames} />
          {!locked ? <SubmitButton short="" label="final" confirmLabel="Tap again to submit the final" confirming={confirming} disabled={problem !== null} onClick={() => void onSubmit()} /> : null}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          {compact ? <ListModeSegs mode={listMode} onChange={setListMode} /> : null}
          <SaveStatus state={queueState} />
          <span className="flex-1 text-right text-gray-600">
            Couples: {view.couples.length} · Scored: {view.couples.length - missing}
          </span>
        </div>
      </div>
      {!locked && (problem || submitError) ? (
        <div className="px-3 pt-2 text-xs text-gray-600">
          {problem ? <p>{problem}</p> : null}
          {submitError ? (
            <p role="alert" className="text-red-700">
              {submitError}
            </p>
          ) : null}
        </div>
      ) : null}
      {view.judge?.isMock ? (
        <p className="mx-2 mt-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Practice sheet: score and submit as normal, but these scores never count towards the results.
        </p>
      ) : null}
      <HomeScreenHint />
      {locked ? (
        <p className="mx-4 mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">Final submitted. Ask the organiser if you need to change a score.</p>
      ) : null}
      {queueState.rejected ? (
        <p role="alert" className="mx-4 mt-3 text-sm text-red-700">
          A score was not saved: {queueState.rejected.message}
        </p>
      ) : null}

      <ul className="mt-1 flex flex-1 flex-col gap-1 px-1" aria-label="Final sheet">
        {listRows(view.couples, listMode, { key: (c) => String(c.number), score: (c) => scores.get(c.id), tied: (c) => equal.includes(c.number) }).map((couple) => {
          const score = scores.get(couple.id);
          const tied = equal.includes(couple.number);
          const leader = people.get(couple.leaderId);
          const follower = people.get(couple.followerId);
          const who = names && (leader?.name || follower?.name) ? `${leader?.name || leader?.bib} & ${follower?.name || follower?.bib}` : null;
          return (
            <li key={couple.id} aria-label={`Couple ${bibsOf(couple)}`} className={`flex min-h-14 max-h-32 flex-1 rounded ${tied ? "ring-2 ring-purple-500" : ""}`}>
              <ScoreTrack
                label={`couple ${bibsOf(couple)}`}
                testId={`couple-${couple.number}`}
                score={score}
                fillClass="bg-gray-200"
                locked={locked}
                lead={bibsOf(couple)}
                rank={score !== undefined ? ordinal(ranks.get(couple.id)!) : undefined}
                onChange={(tenths) => setScore(couple.id, tenths)}
              >
                {who ? <span className="min-w-0 truncate">{who}</span> : null}

              </ScoreTrack>
            </li>
          );
        })}
      </ul>

      {locked ? (
        <div className="px-4 py-3">
          <button type="button" onClick={() => void onReload()} className="text-sm text-gray-600 underline">
            Refresh
          </button>
        </div>
      ) : null}
      {compact ? null : <ListModeBar mode={listMode} onChange={setListMode} hidden={hidden} />}
    </main>
  );
}
