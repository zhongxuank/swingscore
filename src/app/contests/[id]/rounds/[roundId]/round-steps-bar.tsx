"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { validatePanel } from "@/core/panel";
import { highlightSection } from "@/components/highlight";
import { useContestStore, useStoreChanges } from "@/components/use-contest-store";
import type { Round, RoundJudge } from "@/data/types";
import { nextStep, roundSteps, type RoundFacts, type RoundStep } from "@/lib/round-steps";
import { savedHeatsCurrent } from "./heats-section";
import { toPanel } from "./panel-section";

/** Reads everything the next-step bar needs from saved data. Reloads after any change on the page and every 10 seconds. */
export function useRoundFacts(round: Round | null): RoundFacts | null {
  const store = useContestStore();
  const [facts, setFacts] = useState<RoundFacts | null>(null);

  const load = useCallback(async () => {
    if (!round) return;
    try {
      const callback = round.kind === "callback";
      const [entries, judges, heats, couples, links, heatLink, submissions, results, placements, rounds] = await Promise.all([
        store.listRoundEntries(round.id),
        store.listJudges(round.id),
        callback ? store.listHeats(round.id) : Promise.resolve([]),
        callback ? Promise.resolve([]) : store.listCouples(round.id),
        store.listAccessLinks(round.id),
        callback ? store.getHeatSheetLink(round.id) : Promise.resolve(null),
        store.listSubmissions(round.id),
        callback ? store.listRoundResults(round.id) : Promise.resolve({ cuts: [], results: [] }),
        callback ? Promise.resolve([]) : store.listPlacements(round.id),
        store.listRounds(round.contestId)
      ]);
      const counted = judges.filter((judge: RoundJudge) => !judge.isMock);
      const sheetsOf = (judge: RoundJudge) => (!callback ? 1 : judge.assignment === "both" ? 2 : 1);
      const submittedOf = (judge: RoundJudge) =>
        submissions.filter((s) => s.judgeId === judge.id && (callback ? s.role !== null : s.role === null)).length;
      setFacts({
        kind: round.kind,
        contestId: round.contestId,
        position: round.position,
        entries: entries.length,
        panelProblems: validatePanel(round.kind, toPanel(round, judges)),
        heatsSaved: heats.length > 0,
        heatsStale: heats.length > 0 && !savedHeatsCurrent(heats, entries),
        couples: couples.length,
        linkHolders: judges.length + 1,
        linksMade: links.length,
        heatListLink: heatLink !== null,
        sheetsTotal: counted.reduce((sum, judge) => sum + sheetsOf(judge), 0),
        sheetsSubmitted: counted.reduce((sum, judge) => sum + Math.min(sheetsOf(judge), submittedOf(judge)), 0),
        cutsDecided: results.cuts.length,
        countsSet: !callback || (round.yesCount !== null && round.altCount !== null),
        placementsPublished: placements.length > 0,
        nextRoundExists: rounds.some((r) => r.position === round.position + 1)
      });
    } catch {
      // The sections below show their own errors; the bar just keeps its last state.
    }
  }, [store, round]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => clearInterval(timer);
  }, [load]);
  useStoreChanges(useCallback(() => void load(), [load]));

  return facts;
}

const MARK: Record<RoundStep["state"], string> = { done: "✓", todo: "○", waiting: "…" };

function goTo(step: RoundStep) {
  if (!("section" in step.target)) return;
  const section = document.querySelector(`[aria-label="${step.target.section}"]`);
  if (!section) return;
  // Leave room for this bar, which stays at the top.
  const bar = document.querySelector('[aria-label="Round steps"]')?.getBoundingClientRect().height ?? 0;
  highlightSection(section, { offset: bar });
}

function StepButton({ step, className, children }: { step: RoundStep; className: string; children: React.ReactNode }) {
  if ("href" in step.target) {
    return (
      <Link href={step.target.href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => goTo(step)} className={className}>
      {children}
    </button>
  );
}

/** Stays at the top of the round page: the one next step, and a row of every step's state. */
export function RoundStepsBar({ facts }: { facts: RoundFacts | null }) {
  const [open, setOpen] = useState(false);
  if (!facts) return null;
  const steps = roundSteps(facts);
  const next = nextStep(steps);
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.state === "done").length;
  // While waiting on judges, offer an optional step that is still open, such as sharing the heat list.
  const meanwhile =
    next?.state === "waiting" ? steps.find((s) => s.optional && s.state === "todo" && steps.indexOf(s) < steps.indexOf(next)) : undefined;

  return (
    <nav aria-label="Round steps" className="sticky top-0 z-20 -mx-4 border-b border-gray-200 bg-white px-4 py-2 sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {next ? (
            <p className="text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{next.state === "waiting" ? "Waiting" : "Next"}</span>{" "}
              <span className="font-semibold">{next.label}</span>
              {next.detail ? <span className="text-gray-600"> · {next.detail}</span> : null}
            </p>
          ) : (
            <p className="text-sm font-semibold text-green-800">All steps done for this round.</p>
          )}
        </div>
        {meanwhile ? (
          <StepButton step={meanwhile} className="shrink-0 rounded border border-gray-300 px-2 py-1 text-xs text-gray-700">
            {meanwhile.label}
          </StepButton>
        ) : null}
        {next && next.state === "todo" ? (
          <StepButton step={next} className="shrink-0 rounded bg-gray-900 px-3 py-1.5 text-sm font-medium text-white">
            Go
          </StepButton>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="shrink-0 rounded border border-gray-300 px-2 py-1 text-xs text-gray-700"
        >
          {done} of {required.length} {open ? "▴" : "▾"}
        </button>
      </div>

      {open ? (
        <ol className="mt-2 space-y-1 text-sm" aria-label="All steps">
          {steps.map((step) => (
            <li key={step.key}>
              <StepButton
                step={step}
                className={`flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left hover:bg-gray-50 ${step === next ? "font-semibold" : ""}`}
              >
                <span
                  aria-hidden
                  className={`w-4 shrink-0 text-center ${step.state === "done" ? "text-green-700" : step.state === "waiting" ? "text-gray-400" : "text-gray-500"}`}
                >
                  {MARK[step.state]}
                </span>
                <span className="sr-only">{step.state === "done" ? "Done:" : step.state === "waiting" ? "Waiting:" : "To do:"}</span>
                <span className={step.state === "done" ? "text-gray-500" : ""}>{step.label}</span>
                {step.optional ? <span className="text-xs text-gray-400">optional</span> : null}
                {step.detail ? <span className="text-xs font-normal text-gray-500">{step.detail}</span> : null}
              </StepButton>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="mt-1.5 flex gap-1" aria-label="Step progress">
          {steps.map((step) => (
            <li
              key={step.key}
              title={step.label}
              className={`h-1.5 flex-1 rounded-full ${
                step.state === "done" ? "bg-green-600" : step === next ? "bg-gray-900" : step.optional ? "bg-gray-100" : "bg-gray-200"
              }`}
            >
              <span className="sr-only">
                {step.label}: {step.state}
              </span>
            </li>
          ))}
        </ol>
      )}
    </nav>
  );
}
