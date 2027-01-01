"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MarkStatus } from "@/core/callback";
import { MAX_SCORE } from "@/core/score";
import { useAccessStore } from "@/components/use-access";
import type { AccessView } from "@/data/access";
import type { DancerRole } from "@/data/types";
import { buildRoleSheet, listRows, sheetMarks, submitProblems, type ListMode } from "@/lib/judge-sheet";
import type { PendingScore } from "@/lib/score-queue";
import { STAGE_LABELS } from "@/core/round-rules";
import { ListModeBar, ListModeSegs, NamesToggle, Seg, SheetName, SheetTitle, SubmitButton, useCompact, useHideOnScroll, useShowNames } from "./sheet-controls";
import { HomeScreenHint } from "./home-screen-hint";
import { ScoreTrack } from "./score-track";
import { SaveStatus } from "./save-status";
import { useScoreQueue } from "./use-score-queue";

const FILL: Record<MarkStatus | "none", string> = { yes: "bg-green-200", alt: "bg-yellow-200", no: "bg-red-200", none: "bg-gray-200" };

type RoleView = "both" | DancerRole;

const ROLE_TITLE: Record<DancerRole, string> = { leader: "Leaders", follower: "Followers" };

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
  const [submitted, setSubmitted] = useState<Set<DancerRole>>(() => new Set(view.submitted));
  const [confirming, setConfirming] = useState<DancerRole | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const compact = useCompact();
  const hidden = useHideOnScroll();
  const lastChange = useRef(0);
  const heatStrip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setNarrow(isNarrowPortrait());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const send = useCallback(
    (change: PendingScore) => access.saveScore(token, change.competitorId, change.tenths, change.changedAt),
    [access, token]
  );
  const { state: queueState, enqueue } = useScoreQueue(token, "scores", send, setScores);

  useEffect(() => {
    heatStrip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [heatNumber, mode]);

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
    enqueue({ competitorId, tenths: value, changedAt: new Date(now).toISOString() });
  }

  async function onSubmit(role: DancerRole) {
    if (confirming !== role) {
      setConfirming(role);
      return;
    }
    setConfirming(null);
    setSubmitError(null);
    if (queueState.pending.length > 0) {
      setSubmitError("Some scores are still saving. Submit again once the status shows All saved.");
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

  const tieMessages = shown
    .filter((r) => r.tiedBibs.size > 0)
    .map((r) => `${multi ? `${ROLE_TITLE[r.role]}: ` : ""}${isChief ? "Equal scores" : "Tie across a boundary"}: ${[...r.tiedBibs].join(", ")}`);
  const unlocked = shown.filter((r) => !r.locked);
  const problemMessages = unlocked.filter((r) => r.problems.length > 0).map((r) => `${multi ? `${ROLE_TITLE[r.role]}: ` : ""}${r.problems[0]}`);
  const roleLine = shown.map((r) => ROLE_TITLE[r.role]).join(" + ");
  const countsText = `Dancers: ${shown.map((r) => r.sheet.dancers.length).join(" / ")} · Scored: ${shown.map((r) => r.scored).join(" / ")}${
    view.round.yesCount !== null ? ` · Yes: ${view.round.yesCount} · Alt: ${view.round.altCount}` : ""
  }`;

  const status = <SaveStatus state={queueState} />;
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
  // With many heats the strip scrolls sideways: All comes first so it is always in reach, finished heats get a tick,
  // labels shorten past five heats, and the chosen heat scrolls into view.
  const heatDone = (n: number) =>
    shown.every((r) => (r.sheet.heats.find((h) => h.number === n)?.rows ?? []).every((row) => row.redancer || scores.has(row.competitorId)));
  const shortHeats = compact || heatNumbers.length > 5;
  const heatButton = (key: string, pressed: boolean, done: boolean, label: string, text: string, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded text-sm ${compact ? "h-8 px-2" : "h-9 min-w-12 flex-1 px-2"} ${
        pressed ? "bg-gray-900 font-semibold text-white" : done ? "border border-green-400 bg-green-50 text-green-800" : "border border-gray-300 bg-white"
      }`}
    >
      {text}
      {done ? " ✓" : ""}
    </button>
  );
  const heatSegs = (
    <div ref={heatStrip} className={`flex min-w-0 gap-1 overflow-x-auto ${compact ? "" : "flex-1"}`} role="group" aria-label="View">
      {heatButton("all", mode === "all", false, "Overall", "All", () => setMode("all"))}
      {heatNumbers.map((n) =>
        heatButton(`h${n}`, mode === "heat" && activeHeat === n, heatDone(n), `Heat ${n}`, shortHeats ? `H${n}` : `Heat ${n}`, () => {
          setMode("heat");
          setHeatNumber(n);
        })
      )}
    </div>
  );
  const nextHeat = heatNumbers.find((n) => n > activeHeat);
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
              <SheetName name={view.judge?.name} isChief={isChief} />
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
              <SheetTitle name={view.judge?.name} isChief={isChief} detail={`${STAGE_LABELS[view.round.stage]} – ${roleLine} · ${view.contest.name}`} />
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

      {mode === "heat" && nextHeat !== undefined ? (
        <div className="px-2 pt-2">
          <button
            type="button"
            onClick={() => {
              setHeatNumber(nextHeat);
              window.scrollTo({ top: 0 });
            }}
            className="h-11 w-full rounded border border-gray-300 bg-white text-sm font-medium"
          >
            Next: Heat {nextHeat} →
          </button>
        </div>
      ) : null}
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
