"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { validatePanel } from "@/core/panel";
import { checkNewStage, ROUND_STAGES, STAGE_LABELS, type RoundStage } from "@/core/round-rules";
import { highlightSection } from "@/components/highlight";
import { StatusBadge } from "@/components/status-badge";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import { StoreError } from "@/data/store";
import type { Contest, ContestJudge, Round, RoundJudge } from "@/data/types";
import { choicesFromJudges, panelSummary, type PanelChoice } from "@/lib/panel-choices";
import { CompetitorsSection } from "./competitors-section";
import { JudgeListSection } from "./judge-list-section";
import { NewRoundForm } from "./new-round-form";
import { toPanel } from "./rounds/[roundId]/panel-section";

/** The previous round's panel as a starting point. In a final everyone judges couples, so roles become "both". */
function startingChoices(previous: RoundJudge[], stage: RoundStage): PanelChoice[] {
  const choices = choicesFromJudges(previous);
  return stage === "final" ? choices.map((c) => (c.role === "chief" ? c : { ...c, role: "both" as const })) : choices;
}

export function ContestDetail({ contestId }: { contestId: string }) {
  const store = useContestStore();
  const [contest, setContest] = useState<Contest | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [panels, setPanels] = useState<Record<string, RoundJudge[]>>({});
  const [judgeList, setJudgeList] = useState<ContestJudge[]>([]);
  const [judgeListVersion, setJudgeListVersion] = useState(0);
  const [competitorCount, setCompetitorCount] = useState<number | null>(null);
  const [newStage, setNewStage] = useState<RoundStage | null>(null);
  const [missing, setMissing] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const loaded = await store.getContest(contestId);
      setContest(loaded);
      setName(loaded.name);
      const list = await store.listRounds(contestId);
      setRounds(list);
      const loaded2 = await Promise.all(list.map(async (round) => [round.id, await store.listJudges(round.id)] as const));
      setPanels(Object.fromEntries(loaded2));
    } catch (problem) {
      if (problem instanceof StoreError && problem.code === "not_found") setMissing(true);
      else setError(errorMessage(problem));
    }
  }, [store, contestId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Links such as /contests/1#competitors, from a round's next-step bar, point at what needs doing here.
  const ready = contest !== null;
  useEffect(() => {
    if (!ready || !window.location.hash) return;
    const section = document.getElementById(window.location.hash.slice(1));
    if (section) window.setTimeout(() => highlightSection(section), 300);
  }, [ready]);

  const onJudgeList = useCallback((list: ContestJudge[]) => setJudgeList(list), []);
  const onCompetitorCount = useCallback((n: number) => setCompetitorCount(n), []);
  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await load();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  if (missing) {
    return (
      <p className="text-sm text-gray-600">
        This contest does not exist or is not yours. <Link href="/contests" className="underline">Back to contests</Link>
      </p>
    );
  }
  if (!contest) return <p className="text-sm text-gray-500">Loading…</p>;

  const stages = rounds.map((round) => round.stage);
  const addable = ROUND_STAGES.filter((stage) => checkNewStage(stages, stage) === null);

  function onRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() => store.renameContest(contestId, name));
  }

  return (
    <div className="space-y-6">
      <Link href="/contests" className="text-sm text-gray-600 underline">
        All contests
      </Link>

      <form onSubmit={onRename} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="contest-name" className="sr-only">
          Contest name
        </label>
        <input
          id="contest-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="flex-1 rounded border border-gray-300 px-3 py-2 text-xl font-semibold"
        />
        <button
          type="submit"
          disabled={name.trim() === "" || name.trim() === contest.name}
          className="rounded border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"
        >
          Rename
        </button>
      </form>

      {contest.archivedAt ? (
        <div className="flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          <span>This contest is archived.</span>
          <button type="button" onClick={() => void run(() => store.restoreContest(contestId))} className="underline">
            Restore
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <CompetitorsSection contestId={contestId} onCount={onCompetitorCount} />

      <JudgeListSection key={judgeListVersion} contestId={contestId} onChange={onJudgeList} />

      <section id="rounds" className="space-y-3 rounded-lg border border-gray-200 p-4" aria-label="Rounds">
        <h2 className="text-lg font-semibold">
          <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-900 text-sm text-white">3</span>
          Rounds
        </h2>
        {rounds.length === 0 ? (
          <p className="text-sm text-gray-600">Add each round with its judges. Open a round to make heats and private links.</p>
        ) : null}
        {competitorCount === 0 || judgeList.length === 0 ? (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {competitorCount === 0 && judgeList.length === 0
              ? "Add competitors (step 1) and judges (step 2) first."
              : competitorCount === 0
                ? "Add competitors (step 1) before the first round's heats."
                : "Add judges (step 2) first, so you can tick who judges each round."}
          </p>
        ) : null}
        {rounds.length > 0 ? (
          <ul className="divide-y divide-gray-200 rounded border border-gray-200">
            {rounds.map((round) => {
              const panel = panels[round.id] ?? [];
              const problems = validatePanel(round.kind, toPanel(round, panel));
              return (
                <li key={round.id}>
                  <Link href={`/contests/${contestId}/rounds/${round.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {round.position}. {STAGE_LABELS[round.stage]}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {panelSummary(panel)}
                        {round.kind === "callback" && round.yesCount !== null ? ` · ${round.yesCount} yes, ${round.altCount ?? 0} alt` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {problems.length === 0 ? (
                        <StatusBadge tone="ok" live={false}>Panel ready</StatusBadge>
                      ) : (
                        <StatusBadge tone="idle" live={false}>Panel not ready</StatusBadge>
                      )}
                      <span aria-hidden className="text-gray-400">›</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}

        {newStage ? (
          <NewRoundForm
            key={newStage}
            contestId={contestId}
            stage={newStage}
            judgeNames={judgeList.map((j) => j.name)}
            initialChoices={rounds.length > 0 ? startingChoices(panels[rounds[rounds.length - 1].id] ?? [], newStage) : []}
            onJudgeAdded={() => setJudgeListVersion((v) => v + 1)}
            onCreated={() => {
              setNewStage(null);
              void load();
            }}
            onCancel={() => setNewStage(null)}
          />
        ) : addable.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {addable.map((stage: RoundStage) => (
              <button
                key={stage}
                type="button"
                onClick={() => setNewStage(stage)}
                className={`rounded px-3 py-2 text-sm ${stage === addable[0] ? "bg-gray-900 font-medium text-white" : "border border-gray-300"}`}
              >
                + Add {STAGE_LABELS[stage]}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">The final is the last round.</p>
        )}
      </section>

      {!contest.archivedAt ? (
        <button type="button" onClick={() => void run(() => store.archiveContest(contestId))} className="text-sm text-gray-600 underline">
          Archive this contest
        </button>
      ) : null}
    </div>
  );
}
