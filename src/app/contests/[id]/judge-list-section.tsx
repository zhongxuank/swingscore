"use client";

import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { SaveBadge } from "@/components/save-badge";
import type { SaveState } from "@/components/use-autosave";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { ContestJudge } from "@/data/types";
import { sameName } from "@/lib/panel-choices";

/**
 * Step 2 on the contest page: everyone who will judge any round, added once. Each round then ticks who judges it.
 * A name saves when you leave the line or press Enter.
 */
export function JudgeListSection({ contestId, onChange }: { contestId: string; onChange?: (judges: ContestJudge[]) => void }) {
  const store = useContestStore();
  const [judges, setJudges] = useState<ContestJudge[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<string | null>(null);
  const [fromRounds, setFromRounds] = useState<string[]>([]);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, rounds] = await Promise.all([store.listContestJudges(contestId), store.listRounds(contestId)]);
      setJudges(list);
      onChange?.(list);
      // Contests set up before the judge list existed: offer to bring their round panels' names onto the list.
      const panels = await Promise.all(rounds.map((round) => store.listJudges(round.id)));
      const names: string[] = [];
      for (const judge of panels.flat()) {
        if (!list.some((j) => sameName(j.name, judge.name)) && !names.some((n) => sameName(n, judge.name))) names.push(judge.name);
      }
      setFromRounds(names);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, [store, contestId, onChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(action: () => Promise<unknown>) {
    setState("saving");
    setError(null);
    try {
      await action();
      await load();
      setState("saved");
      return true;
    } catch (problem) {
      setError(errorMessage(problem));
      setState("error");
      return false;
    }
  }

  /** Saves the new line. With `another`, opens a fresh line straight after, for typing a list quickly. */
  async function addNew(another = false) {
    const name = adding?.trim() ?? "";
    if (name === "") {
      setAdding(null);
      return;
    }
    if (await save(() => store.addContestJudge(contestId, name))) setAdding(another ? "" : null);
  }

  async function rename(judge: ContestJudge) {
    const draft = drafts[judge.id];
    if (draft === undefined || draft.trim() === judge.name) {
      setDrafts(({ [judge.id]: _skip, ...rest }) => (void _skip, rest));
      return;
    }
    if (await save(() => store.renameContestJudge(judge.id, draft))) setDrafts(({ [judge.id]: _skip, ...rest }) => (void _skip, rest));
  }

  const onEnter = (action: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      action();
    }
  };

  return (
    <section id="judges" className="space-y-3 rounded-lg border border-gray-200 p-4" aria-label="Judges">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-900 text-sm text-white">2</span>
          Judges{" "}
          {judges ? <span className="text-sm font-normal text-gray-500">{judges.length} on the list</span> : null}
        </h2>
        {judges && judges.length > 0 ? <SaveBadge state={state} /> : null}
      </div>
      <p className="text-sm text-gray-600">Add everyone who judges any round, chief judge included. You pick who judges each round when you add it.</p>

      {fromRounds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>Judges on your rounds but not on this list: {fromRounds.join(", ")}.</span>
          <button
            type="button"
            onClick={() => void save(async () => { for (const name of fromRounds) await store.addContestJudge(contestId, name); })}
            className="rounded border border-amber-400 bg-white px-2 py-1 text-xs font-medium"
          >
            Add them to the list
          </button>
        </div>
      ) : null}

      {judges === null ? <p className="text-sm text-gray-500">Loading…</p> : null}
      {judges && (judges.length > 0 || adding !== null) ? (
        <ul className="divide-y divide-gray-100 rounded border border-gray-200 text-sm">
          {judges.map((judge, index) => (
            <li key={judge.id} className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-5 shrink-0 text-right text-xs text-gray-400">{index + 1}</span>
              <label htmlFor={`judge-${judge.id}`} className="sr-only">
                Judge {index + 1} name
              </label>
              <input
                id={`judge-${judge.id}`}
                value={drafts[judge.id] ?? judge.name}
                onChange={(event) => setDrafts((current) => ({ ...current, [judge.id]: event.target.value }))}
                onBlur={() => void rename(judge)}
                onKeyDown={onEnter(() => undefined)}
                className="min-w-0 flex-1 rounded border border-transparent px-2 py-1 hover:border-gray-300 focus:border-gray-400"
              />
              <button type="button" onClick={() => void save(() => store.removeContestJudge(judge.id))} className="text-xs text-gray-500 underline" aria-label={`Remove ${judge.name} from the list`}>
                Remove
              </button>
            </li>
          ))}
          {adding !== null ? (
            <li className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-5 shrink-0 text-right text-xs text-gray-400">{judges.length + 1}</span>
              <label htmlFor="new-contest-judge" className="sr-only">
                New judge&apos;s name
              </label>
              <input
                id="new-contest-judge"
                autoFocus
                value={adding}
                onChange={(event) => setAdding(event.target.value)}
                onBlur={() => void addNew()}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setAdding(null);
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addNew(true);
                  }
                }}
                placeholder="Name"
                className="min-w-0 flex-1 rounded border border-amber-400 bg-amber-50 px-2 py-1"
              />
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => void addNew()} className="rounded bg-gray-900 px-3 py-1 text-xs font-medium text-white">
                Add
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => {
          setError(null);
          setAdding("");
        }}
        disabled={adding !== null}
        data-step-focus={judges && judges.length === 0 ? "" : undefined}
        className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50"
      >
        + Add new judge
      </button>
    </section>
  );
}
