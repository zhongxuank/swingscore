"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MarkStatus } from "@/core/callback";
import { MAX_SCORE } from "@/core/score";
import { useAccessStore } from "@/components/use-access";
import type { AccessView } from "@/data/access";
import type { DancerRole } from "@/data/types";
import { buildRoleSheet, listRows, sheetMarks, submitProblems, type ListMode } from "@/lib/judge-sheet";
import { createScoreQueue, type QueueState } from "@/lib/score-queue";
import { STAGE_LABELS } from "@/core/round-rules";
import { ListModeBar, ListModeSegs, NamesToggle, Seg, SubmitButton, useCompact, useHideOnScroll, useShowNames } from "./sheet-controls";
import { HomeScreenHint } from "./home-screen-hint";
import { ScoreTrack } from "./score-track";

const FILL: Record<MarkStatus | "none", string> = { yes: "bg-green-200", alt: "bg-yellow-200", no: "bg-red-200", none: "bg-gray-200" };

type RoleView = "both" | DancerRole;

const ROLE_TITLE: Record<DancerRole, string> = { leader: "Leaders", follower: "Followers" };

export function queueStorage(token: string, kind = "scores") {
  const key = `swingscore-${kind}-${token.slice(0, 16)}`;
  return {
    read: () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (value: string) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // No storage (private mode): changes still send, they just don't survive a reload.
      }
    }
  };
}

function defaultRoleView(view: AccessView): RoleView {
  if (view.roles.length < 2) return view.roles[0];
  const wide = window.innerWidth >= 640 || window.innerWidth > window.innerHeight;
  return wide ? "both" : view.roles[0];
}

const isNarrowPortrait = () => window.innerWidth < 640 && window.innerHeight > window.innerWidth;

export function JudgeSheet({ token, view, onReload, tabs }: { token: string; view: AccessView; onReload: () => Promise<void>; tabs?: ReactNode }) {
  const access = useAccessStore();
  const [roleView, setRoleView] = useState<RoleView>(() => defaultRoleView(view));
  const [mode, setMode] = useState<"heat" | "all">("heat");
  const [listMode, setListMode] = useState<ListMode>("all");
  const [names, setNames] = useShowNames();
  const [heatNumber, setHeatNumber] = useState(1);
  const [scores, setScores] = useState<Map<string, number>>(() => new Map(view.scores.map((s) => [s.competitorId, s.tenths])));
  const [queueState, setQueueState] = useState<QueueState>({ status: "saved", pending: [], rejected: null });
  const [submitted, setSubmitted] = useState<Set<DancerRole>>(() => new Set(view.submitted));
  const [confirming, setConfirming] = useState<DancerRole | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const compact = useCompact();
  const hidden = useHideOnScroll();
  const queueRef = useRef<ReturnType<typeof createScoreQueue> | null>(null);
  const lastChange = useRef(0);

  useEffect(() => {
    const update = () => setNarrow(isNarrowPortrait());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Start the save queue once. Unsent changes from an earlier visit win over what the server sent.
  useEffect(() => {
    const queue = createScoreQueue({
      storage: queueStorage(token),
      send: (change) => access.saveScore(token, change.competitorId, change.tenths, change.changedAt),
      onChange: setQueueState
    });
    queueRef.current = queue;
    const unsent = queue.state().pending;
    if (unsent.length > 0) {
      setScores((current) => {
        const next = new Map(current);
        for (const change of unsent) {
          if (change.tenths === null) next.delete(change.competitorId);
          else next.set(change.competitorId, change.tenths);
        }
        return next;
      });
      queue.retry();
    }
    const onOnline = () => queue.retry();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [access, token]);

  const isChief = view.judge?.isChief ?? false;
  const shownRoles: DancerRole[] = roleView === "both" ? view.roles : [roleView];
  const nameById = useMemo(() => new Map(view.competitors.map((c) => [c.id, c.name])), [view.competitors]);

  // Each role keeps its own sheet, colours, ties and submit rules.
  const perRole = useMemo(() => {
    return view.roles.map((role) => {
      const sheet = buildRoleSheet(view, role);
      const marks = sheetMarks(sheet, scores, view.round.yesCount, view.round.altCount);
      const problems = submitProblems(sheet, scores, marks, isChief);
      const tiedBibs = new Set((isChief ? marks.equalScores : marks.boundaryTies).flat());
      const locked = submitted.has(role) || view.round.status === "complete";
      return { role, sheet, marks, problems, tiedBibs, locked, scored: sheet.dancers.filter((d) => scores.has(d.competitorId)).length };
    });
  }, [view, scores, submitted, isChief]);
  const shown = perRole.filter((r) => shownRoles.includes(r.role));
  const multi = shown.length > 1;

  const heatNumbers = [...new Set(shown.flatMap((r) => r.sheet.heats.map((h) => h.number)))].sort((a, b) => a - b);
  const activeHeat = heatNumbers.includes(heatNumber) ? heatNumber : (heatNumbers[0] ?? 1);

  function setScore(role: DancerRole, competitorId: string, tenths: number | null) {
    if (perRole.find((r) => r.role === role)?.locked) return;
    const now = Math.max(Date.now(), lastChange.current + 1);
    lastChange.current = now;
    const value = tenths === null ? null : Math.min(Math.max(tenths, 0), MAX_SCORE);
    setScores((current) => {
      const next = new Map(current);
      if (value === null) next.delete(competitorId);
      else next.set(competitorId, value);
      return next;
    });
    setConfirming(null);
    queueRef.current?.enqueue({ competitorId, tenths: value, changedAt: new Date(now).toISOString() });
  }

  async function onSubmit(role: DancerRole) {
    if (confirming !== role) {
      setConfirming(role);
      return;
    }
    setConfirming(null);
    setSubmitError(null);
    if (queueState.pending.length > 0) {
      setSubmitError("Some scores are still saving. Submit again once the status shows Saved.");
      return;
    }
    try {
      await access.submitSheet(token, role);
      setSubmitted((current) => new Set(current).add(role));
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not submit.");
    }
  }

  async function goLandscape() {
    try {
      await document.documentElement.requestFullscreen();
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      // Not supported here; turning the phone does the same job.
    }
  }

  const statusText =
    queueState.status === "saved" ? "Saved" : queueState.status === "saving" ? "Saving…" : `Offline, ${queueState.pending.length} waiting`;
  const tieMessages = shown
    .filter((r) => r.tiedBibs.size > 0)
    .map((r) => `${multi ? `${ROLE_TITLE[r.role]}: ` : ""}${isChief ? "Equal scores" : "Tie across a boundary"}: ${[...r.tiedBibs].join(", ")}`);
  const unlocked = shown.filter((r) => !r.locked);
  const problemMessages = unlocked.filter((r) => r.problems.length > 0).map((r) => `${multi ? `${ROLE_TITLE[r.role]}: ` : ""}${r.problems[0]}`);
  const roleLine = shown.map((r) => ROLE_TITLE[r.role]).join(" + ");
  const countsText = `Dancers: ${shown.map((r) => r.sheet.dancers.length).join(" / ")} · Scored: ${shown.map((r) => r.scored).join(" / ")}${
    view.round.yesCount !== null ? ` · Yes: ${view.round.yesCount} · Alt: ${view.round.altCount}` : ""
  }`;

  const status = (
    <span aria-live="polite" role="status" className={`shrink-0 ${queueState.status === "offline" ? "font-semibold text-red-700" : "text-gray-600"}`}>
      {statusText}
    </span>
  );
  const namesToggle = <NamesToggle names={names} onChange={setNames} short={compact} />;
  const listSegs = <ListModeSegs mode={listMode} onChange={setListMode} />;
  const twoRoles = view.roles.length > 1;
  const submits = unlocked.map((r) => (
    <SubmitButton
      key={r.role}
      short={multi ? `${ROLE_TITLE[r.role][0]} ` : ""}
      label={ROLE_TITLE[r.role].toLowerCase()}
      confirming={confirming === r.role}
      disabled={r.problems.length > 0}
      onClick={() => void onSubmit(r.role)}
    />
  ));
  const roleSegs =
    view.roles.length > 1 ? (
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Role view">
        <Seg pressed={roleView === "both"} onClick={() => setRoleView("both")} label="Leaders and followers" className={compact ? "px-2" : ""}>
          L+F
        </Seg>
        {view.roles.map((r) => (
          <Seg key={r} pressed={roleView === r} onClick={() => setRoleView(r)} label={`${ROLE_TITLE[r]} only`} className={compact ? "px-2" : ""}>
            {ROLE_TITLE[r][0]}
          </Seg>
        ))}
      </div>
    ) : null;
  const heatSegs = (
    <div className={`flex min-w-0 gap-1 overflow-x-auto ${compact ? "" : "flex-1"}`} role="group" aria-label="View">
      {heatNumbers.map((n) => (
        <Seg
          key={n}
          pressed={mode === "heat" && activeHeat === n}
          onClick={() => {
            setMode("heat");
            setHeatNumber(n);
          }}
          label={`Heat ${n}`}
          className={compact ? "px-2" : "h-9 min-w-14 flex-1 px-2"}
        >
          {compact ? `H${n}` : `Heat ${n}`}
        </Seg>
      ))}
      <Seg pressed={mode === "all"} onClick={() => setMode("all")} label="Overall" className={compact ? "px-2" : "h-9 min-w-14 flex-1 px-2"}>
        All
      </Seg>
    </div>
  );
  // One line for ties and what still blocks Done. It always keeps its height, so the rows never jump.
  const notes = [...tieMessages, ...problemMessages].join(" · ");

  return (
    <main className={`flex min-h-[100dvh] flex-col ${compact ? "pb-2" : "pb-16"}`}>
      <div
        className={`sticky top-0 z-10 border-b border-gray-200 bg-white px-2 transition-transform duration-200 ${hidden ? "-translate-y-full" : ""} ${
          compact ? "space-y-1 py-1" : "space-y-1.5 py-1.5"
        }`}
      >
        {compact ? (
          <>
            <div className="flex items-center gap-1.5">
              {tabs}
              {roleSegs}
              {heatSegs}
              {twoRoles ? null : (
                <>
                  <span className="mx-0.5 h-6 border-l border-gray-300" aria-hidden />
                  {listSegs}
                </>
              )}
              <span className="flex-1" />
              {namesToggle}
              {submits}
            </div>
            <div className="flex min-h-4 items-center gap-2 text-xs">
              {twoRoles ? listSegs : null}
              {status}
              <p className="min-w-0 flex-1 truncate text-right text-purple-800" aria-live="polite" title={notes}>
                {notes || <span className="text-gray-500">{countsText}</span>}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {tabs}
              <p className="min-w-0 flex-1 truncate text-sm font-medium">
                {view.contest.name} · {STAGE_LABELS[view.round.stage]} – {roleLine} · {view.judge?.name}
              </p>
              {namesToggle}
              {submits}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
              {status}
              <span className="text-gray-600">{countsText}</span>
            </div>
            <div className="flex items-center gap-2">
              {roleSegs}
              {heatSegs}
            </div>
            <p className="min-h-4 text-xs text-purple-800" aria-live="polite">
              {notes}
            </p>
          </>
        )}
      </div>

      {submitError ? (
        <p role="alert" className="px-3 pt-2 text-xs text-red-700">
          {submitError}
        </p>
      ) : null}

      {view.judge?.isMock ? (
        <p className="mx-2 mt-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Practice sheet: score and submit as normal, but these scores never count towards the results.
        </p>
      ) : null}
      <HomeScreenHint />

      {multi && narrow && !hintDismissed ? (
        <p className="mx-3 mt-3 flex items-start gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <span className="flex-1">
            Turn your phone sideways to see both roles comfortably.{" "}
            <button type="button" onClick={() => void goLandscape()} className="underline">
              Fullscreen landscape
            </button>
          </span>
          <button type="button" aria-label="Dismiss hint" onClick={() => setHintDismissed(true)} className="px-1 text-lg leading-none">
            ×
          </button>
        </p>
      ) : null}

      {queueState.rejected ? (
        <p role="alert" className="mx-3 mt-3 text-sm text-red-700">
          A score was not saved: {queueState.rejected.message}
        </p>
      ) : null}

      {heatNumbers.length === 0 ? <p className="p-4 text-sm text-gray-600">Heats are not ready yet. Check back soon.</p> : null}

      <div className={`flex-1 ${multi ? "grid grid-cols-2 gap-x-2 px-1" : "flex flex-col"}`}>
        {shown.map((r) => {
          const heat = r.sheet.heats.find((h) => h.number === activeHeat);
          const source = mode === "heat" ? (heat?.rows ?? []) : r.sheet.dancers;
          const rows = listRows(source, listMode, {
            key: (row) => row.bib,
            score: (row) => scores.get(row.competitorId),
            last: (row) => row.redancer,
            tied: (row) => r.tiedBibs.has(row.bib)
          });
          return (
            <section key={r.role} className="flex min-w-0 flex-col">
              {multi ? (
                <h2 className={`px-2 text-sm font-semibold text-gray-700 ${compact ? "pt-1" : "pt-2 pb-1"}`}>
                  {ROLE_TITLE[r.role]}
                  {r.locked ? " ✓" : ""} <span className="font-normal text-gray-500">{r.scored} of {r.sheet.dancers.length}</span>
                </h2>
              ) : null}
              {r.locked ? (
                <p className="mx-2 mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
                  {ROLE_TITLE[r.role]} submitted. Ask the organiser if you need to change a score.
                </p>
              ) : null}
              <ul className="mt-1 flex flex-1 flex-col gap-1 px-1" aria-label={`${ROLE_TITLE[r.role]} sheet`}>
                {rows.map((row) => {
                  const score = scores.get(row.competitorId);
                  const status = r.marks.status.get(row.competitorId) ?? "none";
                  const tied = !row.redancer && r.tiedBibs.has(row.bib);
                  const name = names ? nameById.get(row.competitorId) : null;
                  return (
                    <li
                      key={`${row.competitorId}-${row.redancer}`}
                      className={`flex min-h-14 rounded ${mode === "heat" ? "max-h-32 flex-1" : ""} ${tied ? "ring-2 ring-purple-500" : ""}`}
                      aria-label={`Bib ${row.bib}${row.redancer ? ", redancer" : ""}`}
                    >
                      {row.redancer ? (
                        <div className="flex w-full items-center gap-2 rounded border border-dashed border-gray-300 bg-gray-50 px-2.5 text-gray-400">
                          <span className="shrink-0 font-mono text-2xl font-bold leading-none">{row.bib}</span>
                          <span className="truncate text-sm">Redancer, scored in heat {r.sheet.dancers.find((d) => d.competitorId === row.competitorId)?.heatNumber}</span>
                        </div>
                      ) : (
                        <ScoreTrack
                          label={`bib ${row.bib}`}
                          testId={row.bib}
                          score={score}
                          fillClass={FILL[score === undefined ? "none" : status]}
                          locked={r.locked}
                          lead={row.bib}
                          nameBeside={multi}
                          onChange={(tenths) => setScore(r.role, row.competitorId, tenths)}
                        >
                          {name ? <span className="min-w-0 truncate">{name}</span> : null}
                        </ScoreTrack>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {unlocked.length === 0 ? (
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
