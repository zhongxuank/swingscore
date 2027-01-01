"use client";

import { useCallback, useEffect, useState } from "react";
import { validatePanel, type Panel } from "@/core/panel";
import { STAGE_LABELS } from "@/core/round-rules";
import { SaveBadge } from "@/components/save-badge";
import type { SaveState } from "@/components/use-autosave";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { Round, RoundJudge } from "@/data/types";
import { choicesFromJudges, panelChanges, panelFromChoices, pickerNames, type PanelChoice } from "@/lib/panel-choices";
import { PanelPicker } from "../../panel-picker";

export function toPanel(round: Round, judges: RoundJudge[]): Panel {
  const chief = judges.find((judge) => judge.isChief);
  return {
    judges: judges.filter((judge) => !judge.isChief).map(({ id, name, assignment, isMock }) => ({ id, name, assignment, isMock })),
    chiefJudge: chief ? { name: chief.name } : null,
    chiefJudgeCounts: round.chiefJudgeCounts
  };
}

/** The round's panel, ticked from the contest's judge list. Each change saves straight away. */
export function PanelSection({
  round,
  onJudges
}: {
  round: Round;
  onJudges?: (judges: RoundJudge[]) => void;
}) {
  const store = useContestStore();
  const [judges, setJudges] = useState<RoundJudge[] | null>(null);
  const [list, setList] = useState<string[]>([]);
  const [pending, setPending] = useState<PanelChoice[] | null>(null);
  const [state, setState] = useState<SaveState>("saved");
  const [previous, setPrevious] = useState<Round | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCallback = round.kind === "callback";

  const load = useCallback(async () => {
    try {
      const [panel, contestJudges] = await Promise.all([store.listJudges(round.id), store.listContestJudges(round.contestId)]);
      setJudges(panel);
      setList(contestJudges.map((j) => j.name));
      onJudges?.(panel);
      return panel;
    } catch (problem) {
      setError(errorMessage(problem));
      return null;
    }
  }, [store, round.id, round.contestId, onJudges]);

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

  /** Saves the picked panel: the smallest set of adds, changes and removals, matched by name. */
  async function savePanel(next: PanelChoice[]) {
    if (!judges) return;
    setPending(next);
    setState("saving");
    setError(null);
    try {
      for (const change of panelChanges(judges, next)) {
        if (change.kind === "remove") await store.removeJudge(change.judgeId);
        else if (change.kind === "update") await store.updateJudge(change.judgeId, change.changes);
        else await store.addJudge(round.id, change.judge);
      }
      await load();
      setState("saved");
    } catch (problem) {
      setError(errorMessage(problem));
      setState("error");
      await load();
    }
    setPending(null);
  }

  /**
   * Ticks the previous round's panel here too. In a final everyone judges couples, so leader and follower judges
   * become judges of both; the organiser then trims or adds to reach an odd panel.
   */
  function copyPanel() {
    if (!previous || !judges) return;
    setCopyNote(null);
    void (async () => {
      try {
        const source = choicesFromJudges(await store.listJudges(previous.id));
        const current = choicesFromJudges(judges);
        const added = source.filter((c) => !current.some((h) => h.name.trim().toLowerCase() === c.name.trim().toLowerCase()));
        const next = [
          ...current,
          ...added
            .filter((c) => c.role !== "chief" || !current.some((h) => h.role === "chief"))
            .map((c) => (isCallback || c.role === "chief" ? c : { ...c, role: "both" as const }))
        ];
        await savePanel(next);
        setCopyNote(added.length === 0 ? "Everyone on that panel is already here." : `Ticked ${added.length} from the ${STAGE_LABELS[previous.stage]}. Check the panel below.`);
      } catch (problem) {
        setError(errorMessage(problem));
      }
    })();
  }

  if (!judges) return <p className="text-sm text-gray-500">{error ?? "Loading panel…"}</p>;

  const choices = pending ?? choicesFromJudges(judges);
  const problems = validatePanel(round.kind, panelFromChoices(choices, round.chiefJudgeCounts));

  return (
    <section className="space-y-3" aria-label="Panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          Panel <SaveBadge state={state} />
        </h2>
        {previous ? (
          <button type="button" onClick={copyPanel} disabled={state === "saving"} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">
            Same judges as {STAGE_LABELS[previous.stage]}
          </button>
        ) : null}
      </div>
      <p className="text-sm text-gray-600">Tick who judges this round. The list comes from the contest page; changes save straight away.</p>
      {copyNote ? <p className="text-sm text-gray-700">{copyNote}</p> : null}

      <PanelPicker
        kind={round.kind}
        names={pickerNames(list, choices)}
        choices={choices}
        onChange={(next) => void savePanel(next)}
        onAddJudge={async (name) => {
          await store.addContestJudge(round.contestId, name);
          setList((current) => [...current, name.trim()]);
        }}
        busy={state === "saving"}
      />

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
        <p className="text-sm font-medium text-green-700">✓ Panel is complete.</p>
      )}
    </section>
  );
}
