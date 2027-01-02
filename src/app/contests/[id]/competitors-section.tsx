"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { Competitor, DancerRole } from "@/data/types";
import { COMPETITOR_TEMPLATE_CSV, parseCompetitorSheet } from "@/lib/parse-competitors";

const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(COMPETITOR_TEMPLATE_CSV)}`;

const ROLE_LABEL: Record<DancerRole, string> = { leader: "Leader", follower: "Follower" };

export function CompetitorsSection({ contestId, onCount }: { contestId: string; onCount?: (count: number) => void }) {
  const store = useContestStore();
  const [competitors, setCompetitors] = useState<Competitor[] | null>(null);
  const [text, setText] = useState("");
  const [defaultRole, setDefaultRole] = useState<DancerRole | "">("");
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await store.listCompetitors(contestId);
      setCompetitors(list);
      onCount?.(list.length);
    } catch (problem) {
      setProblems([errorMessage(problem)]);
    }
  }, [store, contestId, onCount]);

  useEffect(() => {
    void load();
  }, [load]);

  const existingBibs = useMemo(() => (competitors ?? []).map((c) => c.bib), [competitors]);
  const sheet = useMemo(() => parseCompetitorSheet(text, defaultRole || null, existingBibs), [text, defaultRole, existingBibs]);
  const good = sheet.rows.filter((row) => !row.problem);
  const bad = sheet.rows.filter((row) => row.problem);

  async function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (good.length === 0) return;
    setBusy(true);
    setProblems([]);
    try {
      await store.addCompetitors(
        contestId,
        good.map((row) => ({ bib: row.bib, role: row.role!, name: row.name }))
      );
      // Keep only the rows that still need fixing, under the heading row if there was one.
      const header = sheet.hasHeader ? text.split(/\r?\n/).find((line) => line.trim() !== "") : undefined;
      setText(bad.length > 0 ? [header, ...bad.map((row) => row.text)].filter(Boolean).join("\n") : "");
      await load();
    } catch (problem) {
      setProblems([errorMessage(problem)]);
    }
    setBusy(false);
  }

  async function onRemove(competitor: Competitor) {
    setProblems([]);
    try {
      await store.removeCompetitor(competitor.id);
      await load();
    } catch (problem) {
      setProblems([errorMessage(problem)]);
    }
  }

  const leaders = competitors?.filter((c) => c.role === "leader") ?? [];
  const followers = competitors?.filter((c) => c.role === "follower") ?? [];

  return (
    <section id="competitors" className="space-y-3 rounded-lg border border-gray-200 p-4" aria-label="Competitors">
      <h2 className="text-lg font-semibold">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-900 text-sm text-white">1</span>
        Competitors{" "}
        {competitors ? (
          <span className="text-sm font-normal text-gray-500">
            {leaders.length} leaders, {followers.length} followers
          </span>
        ) : null}
      </h2>
      <p className="text-sm text-gray-600">Add every dancer first. The first round&apos;s heats are built from this list.</p>

      <form onSubmit={onAdd} className="space-y-2">
        <label htmlFor="competitor-lines" className="block text-sm font-medium">
          Paste competitors
        </label>
        <p className="text-xs text-gray-600">
          In Google Sheets, select the Bib, Role and Name columns with their heading row, copy, and paste here. Any column order works, and
          other columns (email, timestamp) are ignored. You can also type lines such as <span className="font-mono">101 L Ann Lee</span>.{" "}
          <a href={TEMPLATE_HREF} download="swingscore-competitors.csv" className="underline">
            Download a starter sheet
          </a>{" "}
          to import into Google Sheets.
        </p>
        <textarea
          id="competitor-lines"
          data-step-focus={competitors && competitors.length === 0 ? "" : undefined}
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={"Bib\tRole\tName\n101\tLeader\tAnn Lee\n201\tFollower\tBo Tan"}
          className="w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          Rows with no role are
          <select
            value={defaultRole}
            onChange={(event) => setDefaultRole(event.target.value as DancerRole | "")}
            className="rounded border border-gray-300 px-2 py-1"
          >
            <option value="">flagged</option>
            <option value="leader">leaders</option>
            <option value="follower">followers</option>
          </select>
        </label>

        {sheet.rows.length > 0 ? (
          <div className="rounded border border-gray-200" aria-label="Competitors preview">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-3 py-2 text-sm">
              <span>
                <span className="font-semibold">{good.length} ready</span>
                {bad.length > 0 ? <span className="text-red-700"> · {bad.length} to fix</span> : null}
                {sheet.hasHeader ? <span className="text-gray-500"> · heading row read</span> : null}
              </span>
              <button type="submit" disabled={busy || good.length === 0} className="rounded bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
                {busy ? "Adding…" : `Add ${good.length} competitor${good.length === 1 ? "" : "s"}`}
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-1">Bib</th>
                    <th className="px-3 py-1">Role</th>
                    <th className="px-3 py-1">Name</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((row) => (
                    <tr key={row.line} className={row.problem ? "bg-red-50" : "border-t border-gray-100"}>
                      {row.problem ? (
                        <td colSpan={3} className="px-3 py-1 text-red-800">
                          <span className="font-mono text-xs text-gray-600">Line {row.line}: {row.text}</span>
                          <span className="block">{row.problem}</span>
                        </td>
                      ) : (
                        <>
                          <td className="px-3 py-1 font-mono font-semibold">{row.bib}</td>
                          <td className="px-3 py-1">{ROLE_LABEL[row.role!]}</td>
                          <td className="px-3 py-1 text-gray-700">{row.name || <span className="text-gray-400">no name</span>}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bad.length > 0 && good.length > 0 ? (
              <p className="border-t border-gray-200 px-3 py-2 text-xs text-gray-600">Adding keeps the rows to fix in the box.</p>
            ) : null}
          </div>
        ) : null}
      </form>

      {problems.length > 0 ? (
        <ul role="alert" className="list-disc pl-5 text-sm text-red-700">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}

      {competitors && competitors.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {([
            ["Leaders", leaders],
            ["Followers", followers]
          ] as const).map(([title, list]) => (
            <div key={title}>
              <h3 className="mb-1 text-sm font-semibold">{title}</h3>
              <ul className="divide-y divide-gray-100 rounded border border-gray-200 text-sm" aria-label={title}>
                {list.map((competitor) => (
                  <li key={competitor.id} className="flex items-center justify-between px-3 py-1.5">
                    <span>
                      <span className="font-mono font-semibold">{competitor.bib}</span>{" "}
                      <span className="text-gray-600">{competitor.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void onRemove(competitor)}
                      aria-label={`Remove ${ROLE_LABEL[competitor.role].toLowerCase()} ${competitor.bib}`}
                      className="text-xs text-gray-500 underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
