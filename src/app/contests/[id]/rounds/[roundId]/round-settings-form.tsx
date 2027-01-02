"use client";

import { useMemo, useState } from "react";
import { STAGE_LABELS } from "@/core/round-rules";
import { SaveBadge } from "@/components/save-badge";
import { useAutosave } from "@/components/use-autosave";
import type { Round, RoundSettings } from "@/data/types";

const STATUS_LABELS: Record<Round["status"], string> = { setup: "Setup", scoring: "Scoring", complete: "Complete" };

const toField = (value: number | null) => (value === null ? "" : String(value));

/** A count field's value, or undefined when what is typed is not a whole number of zero or more. */
function parseCount(value: string): number | null | undefined {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : undefined;
}

/** Yes and alternate counts and the chief judge toggle. Every change saves by itself; there is no save button. */
export function RoundSettingsForm({ round, onSave }: { round: Round; onSave: (settings: RoundSettings) => Promise<void> }) {
  const [yesCount, setYesCount] = useState(toField(round.yesCount));
  const [altCount, setAltCount] = useState(toField(round.altCount));
  const [chiefJudgeCounts, setChiefJudgeCounts] = useState(round.chiefJudgeCounts);
  const isCallback = round.kind === "callback";

  const yes = parseCount(yesCount);
  const alt = parseCount(altCount);
  // Only valid values are saved; while a field holds something else, the last valid value stays saved.
  const [lastValid, setLastValid] = useState<RoundSettings>(() =>
    isCallback ? { yesCount: round.yesCount, altCount: round.altCount, chiefJudgeCounts: round.chiefJudgeCounts } : { chiefJudgeCounts: round.chiefJudgeCounts }
  );
  const settings = useMemo<RoundSettings>(() => {
    if (!isCallback) return { chiefJudgeCounts };
    return { yesCount: yes === undefined ? lastValid.yesCount : yes, altCount: alt === undefined ? lastValid.altCount : alt, chiefJudgeCounts };
  }, [isCallback, yes, alt, chiefJudgeCounts, lastValid]);
  if (JSON.stringify(settings) !== JSON.stringify(lastValid)) setLastValid(settings);

  const state = useAutosave(settings, onSave);
  const missing = isCallback && (yes === null || alt === null);

  const numberInput = (id: string, label: string, value: string, set: (value: string) => void, invalid: boolean, hint: string) => (
    <label htmlFor={id} className="block text-sm">
      <span className="font-medium">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={value}
        data-step-focus={value.trim() === "" ? "" : undefined}
        aria-invalid={invalid || undefined}
        onChange={(event) => set(event.target.value)}
        className={`mt-1 w-full rounded border px-2 py-1 ${invalid ? "border-red-500" : value.trim() === "" ? "border-amber-400 bg-amber-50" : "border-gray-300"}`}
      />
      <span className={`mt-1 block text-xs ${invalid ? "text-red-700" : "text-gray-500"}`}>{invalid ? "Use a whole number, 0 or more" : hint}</span>
    </label>
  );

  return (
    <section className="space-y-3 rounded border border-gray-200 p-4" aria-label="Round settings">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {round.position}. {STAGE_LABELS[round.stage]} settings
        </h2>
        <span className="flex items-center gap-2">
          <span className="text-xs text-gray-500">
            {isCallback ? "Callback round" : "Final round, Relative Placement"} · {STATUS_LABELS[round.status]}
          </span>
          <SaveBadge state={state} />
        </span>
      </div>

      {isCallback ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {numberInput(`yes-${round.id}`, "Yes per judge", yesCount, setYesCount, yes === undefined, "Set by the chief judge")}
          {numberInput(`alt-${round.id}`, "Alternates per judge", altCount, setAltCount, alt === undefined, "Usually up to 3")}
        </div>
      ) : null}
      {missing ? <p className="text-xs text-amber-800">Fill in both numbers before judges start. Changes save as you type.</p> : null}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={chiefJudgeCounts} onChange={(event) => setChiefJudgeCounts(event.target.checked)} />
        Chief judge&apos;s scores count in the panel
      </label>
    </section>
  );
}
