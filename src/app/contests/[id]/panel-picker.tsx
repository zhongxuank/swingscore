"use client";

import { useState, type KeyboardEvent } from "react";
import type { RoundKind } from "@/core/round-rules";
import { errorMessage } from "@/components/use-contest-store";
import { applyChoice, defaultRole, sameName, type PanelChoice, type PanelRole } from "@/lib/panel-choices";

const CALLBACK_ROLES: Array<[PanelRole, string]> = [
  ["leaders", "Leaders"],
  ["followers", "Followers"],
  ["both", "Both roles"],
  ["chief", "Chief judge"]
];
const FINAL_ROLES: Array<[PanelRole, string]> = [
  ["both", "Judge"],
  ["chief", "Chief judge"]
];

/**
 * The contest's judges with a tick for each one judging this round, their role, and whether they are only
 * practising. "Add new judge" adds a line for someone not on the list yet; they are ticked once added.
 */
export function PanelPicker({
  kind,
  names,
  choices,
  onChange,
  onAddJudge,
  busy = false
}: {
  kind: RoundKind;
  names: string[];
  choices: PanelChoice[];
  onChange: (next: PanelChoice[]) => void;
  /** Adds a name to the contest's judge list. */
  onAddJudge: (name: string) => Promise<void>;
  busy?: boolean;
}) {
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const roles = kind === "callback" ? CALLBACK_ROLES : FINAL_ROLES;

  const choiceOf = (name: string) => choices.find((c) => sameName(c.name, name));

  async function add() {
    const name = adding?.trim() ?? "";
    if (name === "" || saving) {
      if (name === "") setAdding(null);
      return;
    }
    setSaving(true);
    setAddError(null);
    try {
      if (!names.some((n) => sameName(n, name))) await onAddJudge(name);
      if (!choiceOf(name)) onChange(applyChoice(choices, name, { role: defaultRole(kind, choices), practice: false }));
      setAdding(null);
    } catch (problem) {
      setAddError(errorMessage(problem));
    }
    setSaving(false);
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void add();
    } else if (event.key === "Escape") {
      setAdding(null);
      setAddError(null);
    }
  }

  return (
    <div className="space-y-2">
      {names.length === 0 && adding === null ? <p className="text-sm text-gray-500">No judges on the list yet.</p> : null}
      <ul className="divide-y divide-gray-100 rounded border border-gray-200 text-sm" aria-label="Judges for this round">
        {names.map((name, index) => {
          const choice = choiceOf(name);
          return (
            <li key={name} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 ${choice ? "bg-green-50" : ""}`}>
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(choice)}
                  disabled={busy}
                  data-step-focus={index === 0 && choices.length === 0 ? "" : undefined}
                  onChange={(event) =>
                    onChange(applyChoice(choices, name, event.target.checked ? { role: defaultRole(kind, choices), practice: false } : null))
                  }
                  className="h-4 w-4"
                />
                <span className={choice ? "font-medium" : "text-gray-600"}>{name}</span>
              </label>
              {choice ? (
                <span className="flex items-center gap-3">
                  <select
                    aria-label={`Role for ${name}`}
                    value={choice.role}
                    disabled={busy}
                    onChange={(event) => onChange(applyChoice(choices, name, { role: event.target.value as PanelRole, practice: choice.practice }))}
                    className="rounded border border-gray-300 px-2 py-0.5"
                  >
                    {roles.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {choice.role !== "chief" ? (
                    <label className="flex items-center gap-1 text-xs text-gray-700" title="Gets a working sheet, but their scores never count">
                      <input
                        type="checkbox"
                        checked={choice.practice}
                        disabled={busy}
                        onChange={(event) => onChange(applyChoice(choices, name, { role: choice.role, practice: event.target.checked }))}
                        aria-label={`${name} is a practice judge`}
                      />
                      Practice
                    </label>
                  ) : null}
                </span>
              ) : (
                <span className="text-xs text-gray-400">Not judging</span>
              )}
            </li>
          );
        })}
        {adding !== null ? (
          <li className="flex gap-2 px-3 py-2">
            <label htmlFor={`new-judge-${kind}`} className="sr-only">
              New judge&apos;s name
            </label>
            <input
              id={`new-judge-${kind}`}
              autoFocus
              value={adding}
              onChange={(event) => setAdding(event.target.value)}
              onKeyDown={onKey}
              onBlur={() => void add()}
              placeholder="New judge's name"
              className="min-w-0 flex-1 rounded border border-amber-400 bg-amber-50 px-2 py-1"
            />
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => void add()} disabled={saving} className="rounded bg-gray-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50">
              {saving ? "Adding…" : "Add"}
            </button>
          </li>
        ) : null}
      </ul>
      {addError ? (
        <p role="alert" className="text-sm text-red-700">
          {addError}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setAddError(null);
          setAdding("");
        }}
        disabled={adding !== null || busy}
        data-step-focus={names.length === 0 ? "" : undefined}
        className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50"
      >
        + Add new judge
      </button>
    </div>
  );
}
