"use client";

import { useState } from "react";
import { validatePanel } from "@/core/panel";
import { STAGE_LABELS, kindForStage, type RoundStage } from "@/core/round-rules";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { Round } from "@/data/types";
import { panelFromChoices, pickerNames, toNewJudge, type PanelChoice } from "@/lib/panel-choices";
import { PanelPicker } from "./panel-picker";

const count = (value: string): number | null | undefined => {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : undefined;
};

/**
 * Adds a round with its settings and panel in one go, on the contest page: yes and alternate counts for a callback
 * round, and a tick for each judge on the contest's list.
 */
export function NewRoundForm({
  contestId,
  stage,
  judgeNames,
  initialChoices,
  onJudgeAdded,
  onCreated,
  onCancel
}: {
  contestId: string;
  stage: RoundStage;
  judgeNames: string[];
  /** For example the previous round's panel. */
  initialChoices: PanelChoice[];
  onJudgeAdded: () => void;
  onCreated: (round: Round) => void;
  onCancel: () => void;
}) {
  const store = useContestStore();
  const kind = kindForStage(stage);
  const [choices, setChoices] = useState<PanelChoice[]>(initialChoices);
  const [yesCount, setYesCount] = useState("");
  const [altCount, setAltCount] = useState("");
  const [chiefJudgeCounts, setChiefJudgeCounts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const yes = count(yesCount);
  const alt = count(altCount);
  const problems = validatePanel(kind, panelFromChoices(choices, chiefJudgeCounts));
  const label = STAGE_LABELS[stage];

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const round = await store.addRound(contestId, stage);
      await store.updateRoundSettings(
        round.id,
        kind === "callback" ? { yesCount: yes ?? null, altCount: alt ?? null, chiefJudgeCounts } : { chiefJudgeCounts }
      );
      // The chief judge first, so the one-chief rule never trips.
      const ordered = [...choices.filter((c) => c.role === "chief"), ...choices.filter((c) => c.role !== "chief")];
      for (const choice of ordered) await store.addJudge(round.id, toNewJudge(choice));
      onCreated(round);
    } catch (problem) {
      setError(errorMessage(problem));
    }
    setBusy(false);
  }

  const numberField = (id: string, text: string, value: string, set: (v: string) => void, invalid: boolean, hint: string) => (
    <label htmlFor={id} className="block text-sm">
      <span className="font-medium">{text}</span>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={value}
        onChange={(event) => set(event.target.value)}
        aria-invalid={invalid || undefined}
        className={`mt-1 w-full rounded border px-2 py-1 ${invalid ? "border-red-500" : value === "" ? "border-amber-400 bg-amber-50" : "border-gray-300"}`}
      />
      <span className={`mt-1 block text-xs ${invalid ? "text-red-700" : "text-gray-500"}`}>{invalid ? "Use a whole number, 0 or more" : hint}</span>
    </label>
  );

  return (
    <div className="space-y-4 rounded-lg border-2 border-gray-900 p-4" aria-label={`New ${label}`} role="group">
      <h3 className="font-semibold">New {label}</h3>

      {kind === "callback" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {numberField("new-round-yes", "Yes per judge", yesCount, setYesCount, yes === undefined, "Set by the chief judge. You can change it later.")}
          {numberField("new-round-alt", "Alternates per judge", altCount, setAltCount, alt === undefined, "Usually up to 3")}
        </div>
      ) : null}

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Who judges the {label}?</h4>
        <PanelPicker
          kind={kind}
          names={pickerNames(judgeNames, choices)}
          choices={choices}
          onChange={setChoices}
          onAddJudge={async (name) => {
            await store.addContestJudge(contestId, name);
            onJudgeAdded();
          }}
          busy={busy}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={chiefJudgeCounts} onChange={(event) => setChiefJudgeCounts(event.target.checked)} />
          Chief judge&apos;s scores count in the panel
        </label>
        {problems.length > 0 ? (
          <ul className="list-disc rounded border border-amber-300 bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-900" aria-label="Panel problems">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm font-medium text-green-700">✓ Panel is complete.</p>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy || yes === undefined || alt === undefined}
          className="rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Adding…" : `Add ${label}`}
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-gray-600 underline">
          Cancel
        </button>
        {problems.length > 0 ? <span className="text-xs text-gray-500">You can add it now and finish the panel later.</span> : null}
      </div>
    </div>
  );
}
