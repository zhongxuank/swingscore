"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { validatePanel, type Panel } from "@/core/panel";
import { STAGE_LABELS } from "@/core/round-rules";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { JudgeAssignment, Round, RoundJudge } from "@/data/types";
import { LinksSection } from "./links-section";

const ASSIGNMENT_LABELS: Record<JudgeAssignment, string> = { leaders: "Leaders", followers: "Followers", both: "Both roles" };

export function toPanel(round: Round, judges: RoundJudge[]): Panel {
  const chief = judges.find((judge) => judge.isChief);
  return {
    judges: judges.filter((judge) => !judge.isChief).map(({ id, name, assignment, isMock }) => ({ id, name, assignment, isMock })),
    chiefJudge: chief ? { name: chief.name } : null,
    chiefJudgeCounts: round.chiefJudgeCounts
  };
}

export function PanelSection({
  round,
  onJudges,
  linksWarning
}: {
  round: Round;
  onJudges?: (judges: RoundJudge[]) => void;
  /** Shown where links are copied, for example when judges would open an empty sheet. */
  linksWarning?: string | null;
}) {
  const store = useContestStore();
  const [judges, setJudges] = useState<RoundJudge[] | null>(null);
  const [name, setName] = useState("");
  const [assignment, setAssignment] = useState<JudgeAssignment>("leaders");
  const [chiefName, setChiefName] = useState("");
  const [practice, setPractice] = useState(false);
  const [previous, setPrevious] = useState<Round | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCallback = round.kind === "callback";

  const load = useCallback(async () => {
    try {
      const list = await store.listJudges(round.id);
      setJudges(list);
      onJudges?.(list);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, [store, round.id, onJudges]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (round.position === 1) return;
    store
      .listRounds(round.contestId)
      .then((rounds) => setPrevious(rounds.find((r) => r.position === round.position - 1) ?? null))
      .catch(() => setPrevious(null));
  }, [store, round.contestId, round.position]);

  /**
   * Adds the previous round's panel to this one, skipping names already here. In a final everyone judges couples,
   * so leader and follower judges become "both"; the organiser then trims or adds to reach an odd panel.
   */
  function copyPanel() {
    if (!previous || !judges) return;
    setCopyNote(null);
    void run(async () => {
      const source = await store.listJudges(previous.id);
      const here = new Set(judges.map((j) => j.name.trim().toLowerCase()));
      let added = 0;
      for (const judge of source) {
        if (here.has(judge.name.trim().toLowerCase())) continue;
        if (judge.isChief) {
          if (judges.some((j) => j.isChief)) continue;
          await store.addJudge(round.id, { name: judge.name, assignment: "both", isChief: true });
        } else {
          await store.addJudge(round.id, { name: judge.name, assignment: isCallback ? judge.assignment : "both", isMock: judge.isMock });
        }
        added += 1;
      }
      setCopyNote(added === 0 ? "Everyone on that panel is already here." : `Copied ${added} from the ${STAGE_LABELS[previous.stage]}. Check the panel below.`);
    });
  }

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await load();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  function onAddJudge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await store.addJudge(round.id, { name, assignment: isCallback ? assignment : "both", isMock: practice });
      setName("");
      setPractice(false);
    });
  }

  function onAddChief(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      await store.addJudge(round.id, { name: chiefName, assignment: "both", isChief: true });
      setChiefName("");
    });
  }

  if (!judges) return <p className="text-sm text-gray-500">{error ?? "Loading panel…"}</p>;

  const chief = judges.find((judge) => judge.isChief);
  const others = judges.filter((judge) => !judge.isChief);
  const problems = validatePanel(round.kind, toPanel(round, judges));

  return (
    <>
    <section className="space-y-3" aria-label="Panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Panel</h2>
        {previous ? (
          <button type="button" onClick={copyPanel} className="rounded border border-gray-300 px-3 py-1 text-sm">
            Copy panel from {STAGE_LABELS[previous.stage]}
          </button>
        ) : null}
      </div>
      {copyNote ? <p className="text-sm text-gray-700">{copyNote}</p> : null}

      <div className="rounded border border-gray-200 p-3">
        <h3 className="text-sm font-semibold">Chief judge</h3>
        {chief ? (
          <div className="mt-1 flex items-center justify-between text-sm">
            <span>
              {chief.name} <span className="text-gray-500">· judges both roles</span>
            </span>
            <button type="button" onClick={() => void run(() => store.removeJudge(chief.id))} className="text-xs text-gray-500 underline">
              Remove
            </button>
          </div>
        ) : (
          <form onSubmit={onAddChief} className="mt-2 flex gap-2">
            <label htmlFor="chief-name" className="sr-only">
              Chief judge name
            </label>
            <input
              id="chief-name"
              value={chiefName}
              onChange={(event) => setChiefName(event.target.value)}
              placeholder="Name"
              className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <button type="submit" disabled={chiefName.trim() === ""} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">
              Set chief judge
            </button>
          </form>
        )}
      </div>

      <div className="rounded border border-gray-200 p-3">
        <h3 className="text-sm font-semibold">Judges</h3>
        {others.length === 0 ? <p className="mt-1 text-sm text-gray-500">No judges yet.</p> : null}
        <ul className="mt-1 divide-y divide-gray-100 text-sm">
          {others.map((judge) => (
            <li key={judge.id} className="flex items-center justify-between gap-2 py-1.5">
              <span>
                {judge.name}
                {judge.isMock ? <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">Practice, never counts</span> : null}
              </span>
              <span className="flex items-center gap-3">
                {isCallback ? (
                  <select
                    aria-label={`Role for ${judge.name}`}
                    value={judge.assignment}
                    onChange={(event) => void run(() => store.updateJudge(judge.id, { assignment: event.target.value as JudgeAssignment }))}
                    className="rounded border border-gray-300 px-2 py-0.5"
                  >
                    {(["leaders", "followers", "both"] as const).map((value) => (
                      <option key={value} value={value}>
                        {ASSIGNMENT_LABELS[value]}
                      </option>
                    ))}
                  </select>
                ) : null}
                <button type="button" onClick={() => void run(() => store.removeJudge(judge.id))} className="text-xs text-gray-500 underline">
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>

        <form onSubmit={onAddJudge} className="mt-2 flex flex-wrap gap-2">
          <label htmlFor="judge-name" className="sr-only">
            Judge name
          </label>
          <input
            id="judge-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Judge name"
            className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
          />
          {isCallback ? (
            <select
              aria-label="New judge's role"
              value={assignment}
              onChange={(event) => setAssignment(event.target.value as JudgeAssignment)}
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              {(["leaders", "followers", "both"] as const).map((value) => (
                <option key={value} value={value}>
                  {ASSIGNMENT_LABELS[value]}
                </option>
              ))}
            </select>
          ) : null}
          <label className="flex items-center gap-1 text-sm text-gray-700">
            <input type="checkbox" checked={practice} onChange={(event) => setPractice(event.target.checked)} />
            Practice
          </label>
          <button type="submit" disabled={name.trim() === ""} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">
            {practice ? "Add practice judge" : "Add judge"}
          </button>
        </form>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {problems.length > 0 ? (
        <ul className="list-disc rounded border border-amber-300 bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-900" aria-label="Panel problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-green-700">Panel is complete.</p>
      )}
    </section>
    <LinksSection round={round} judges={judges} warning={linksWarning ?? null} />
    </>
  );
}
