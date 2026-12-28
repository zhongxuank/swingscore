"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildHeats, checkHeatSizes, defaultHeatSizes, suggestedHeatCounts, type Heat, type HeatSizes } from "@/core/heats";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import { heatSheetPath } from "@/data/heat-sheet-access";
import type { Competitor, Round, SavedHeat } from "@/data/types";
import { heatSheetText, type HeatSheet } from "@/lib/heat-sheet";

type Slots = Array<{ bib: string; redancer: boolean }>;
const key = (heats: Array<{ leaders: Slots; followers: Slots }>) =>
  JSON.stringify(heats.map((heat) => [heat.leaders, heat.followers].map((slots) => slots.map((s) => `${s.bib}${s.redancer ? "R" : ""}`))));

const judgedCount = (slots: Slots) => slots.filter((s) => !s.redancer).length;
const redancerCount = (heats: Heat[]) => heats.reduce((sum, h) => sum + [...h.leaders, ...h.followers].filter((s) => s.redancer).length, 0);

/** True when the saved heats judge exactly the dancers in the round now, so nobody was added or removed since. */
function savedHeatsCurrent(saved: SavedHeat[], competitors: Competitor[]): boolean {
  const judged = saved.flatMap((heat) => [...heat.leaders, ...heat.followers].filter((s) => !s.redancer).map((s) => s.competitorId)).sort();
  const everyone = competitors.map((c) => c.id).sort();
  return JSON.stringify(judged) === JSON.stringify(everyone);
}

function planSummary(heats: Heat[]): string {
  const split = (role: "leaders" | "followers") => heats.map((h) => judgedCount(h[role])).join(" + ");
  const redancers = redancerCount(heats);
  const extra = heats.length === 1 ? "emcee rotates by hand" : redancers === 0 ? "no redancers" : `${redancers} redancer${redancers === 1 ? "" : "s"}`;
  return `L ${split("leaders")} · F ${split("followers")} · ${extra}`;
}

export function HeatsSection({ round, contestName }: { round: Round; contestName: string }) {
  const store = useContestStore();
  const [heats, setHeats] = useState<SavedHeat[] | null>(null);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [heatCount, setHeatCount] = useState<number | null>(null);
  const [sizes, setSizes] = useState<HeatSizes | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "text" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [saved, list, token] = await Promise.all([store.listHeats(round.id), store.listRoundEntries(round.id), store.getHeatSheetLink(round.id)]);
      setHeats(saved);
      setCompetitors(list);
      setLinkToken(token);
      if (saved.length > 0 && savedHeatsCurrent(saved, list)) {
        setHeatCount(saved.length);
        setSizes({ leaders: saved.map((h) => judgedCount(h.leaders)), followers: saved.map((h) => judgedCount(h.followers)) });
      }
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, [store, round.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const leaders = useMemo(() => competitors.filter((c) => c.role === "leader"), [competitors]);
  const followers = useMemo(() => competitors.filter((c) => c.role === "follower"), [competitors]);
  const bibs = useMemo(() => ({ leaders: leaders.map((c) => c.bib), followers: followers.map((c) => c.bib) }), [leaders, followers]);
  const options = suggestedHeatCounts(leaders.length, followers.length);

  const sizeProblems = heatCount && sizes ? checkHeatSizes(sizes, heatCount, leaders.length, followers.length) : [];
  const draft: Heat[] | null = useMemo(() => {
    if (!heatCount || !sizes || sizeProblems.length > 0 || competitors.length === 0) return null;
    return buildHeats({ ...bibs, heatCount, sizes });
  }, [bibs, heatCount, sizes, sizeProblems.length, competitors.length]);

  if (!heats) return <p className="text-sm text-gray-500">{error ?? "Loading heats…"}</p>;

  const names = new Map(competitors.map((c) => [c.id, c.name]));
  const current = heats.length > 0 && savedHeatsCurrent(heats, competitors);
  const draftIsSaved = draft !== null && heats.length > 0 && key(draft) === key(heats);
  const sheet: HeatSheet | null = current
    ? {
        contest: contestName,
        stage: round.stage,
        heats: heats.map((heat) => ({
          number: heat.number,
          leaders: heat.leaders.map((s) => ({ bib: s.bib, name: names.get(s.competitorId) ?? "", redancer: s.redancer })),
          followers: heat.followers.map((s) => ({ bib: s.bib, name: names.get(s.competitorId) ?? "", redancer: s.redancer }))
        }))
      }
    : null;
  const linkUrl = linkToken && typeof window !== "undefined" ? `${window.location.origin}${heatSheetPath(linkToken)}` : null;

  const fallback =
    heatCount && sizes && JSON.stringify(sizes) === JSON.stringify(defaultHeatSizes(leaders.length, followers.length, heatCount).sizes)
      ? defaultHeatSizes(leaders.length, followers.length, heatCount).evenlySplit
      : null;

  function choose(count: number) {
    setHeatCount(count);
    setSizes(defaultHeatSizes(leaders.length, followers.length, count).sizes);
  }

  function setSize(role: keyof HeatSizes, index: number, value: string) {
    if (!sizes) return;
    const next = [...sizes[role]];
    next[index] = value.trim() === "" ? 0 : Number(value);
    setSizes({ ...sizes, [role]: next });
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (problem) {
      setError(errorMessage(problem));
    }
    setBusy(false);
  }

  const onSave = () =>
    run(async () => {
      if (draft) setHeats(await store.saveHeats(round.id, draft));
    });

  const onMakeLink = () =>
    run(async () => {
      setLinkToken(await store.createHeatSheetLink(round.id));
      setCopied(null);
    });

  async function copy(what: "link" | "text", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
    } catch {
      setCopied(null);
    }
  }

  const blocked =
    competitors.length === 0
      ? round.position === 1
        ? "Add competitors to the contest first."
        : "Waiting for the chief judge to decide the previous round's cut."
      : null;

  return (
    <section className="space-y-3" aria-label="Heats">
      <h2 className="text-lg font-semibold">Heats</h2>
      {blocked ? <p className="text-sm text-gray-600">{blocked}</p> : null}
      {heats.length > 0 && !current ? (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Competitors have changed since these heats were saved. Choose the heats again and save them.
        </p>
      ) : null}

      {!blocked ? (
        <div className="space-y-3 rounded border border-gray-200 p-3">
          <p className="text-sm">
            {leaders.length} leaders and {followers.length} followers. How many heats?
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Number of heats">
            {options.map((count) => {
              const plan = buildHeats({ ...bibs, heatCount: count });
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => choose(count)}
                  aria-pressed={heatCount === count}
                  className={`rounded border px-3 py-1.5 text-left text-sm ${heatCount === count ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300"}`}
                >
                  <span className="block font-semibold">
                    {count} heat{count === 1 ? "" : "s"}
                  </span>
                  <span className={`block text-xs ${heatCount === count ? "text-gray-200" : "text-gray-500"}`}>{planSummary(plan)}</span>
                </button>
              );
            })}
            <label className="flex items-center gap-1 text-sm text-gray-600">
              Other
              <input
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                aria-label="Other number of heats"
                value={heatCount !== null && !options.includes(heatCount) ? heatCount : ""}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 1 && value <= Math.max(leaders.length, followers.length)) choose(value);
                }}
                className="w-16 rounded border border-gray-300 px-2 py-1"
              />
            </label>
          </div>

          {heatCount && sizes ? (
            <div className="space-y-2">
              <table className="text-sm" aria-label="Dancers judged per heat">
                <thead>
                  <tr className="text-xs uppercase text-gray-500">
                    <th className="pr-3 text-left font-semibold">Judged in</th>
                    <th className="px-2 font-semibold">Leaders</th>
                    <th className="px-2 font-semibold">Followers</th>
                    <th className="px-2 text-left font-semibold">Redancers</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: heatCount }, (_, index) => {
                    const heat = draft?.[index];
                    const extra = heat ? heat.leaders.length - judgedCount(heat.leaders) + heat.followers.length - judgedCount(heat.followers) : 0;
                    return (
                      <tr key={index}>
                        <td className="pr-3">Heat {index + 1}</td>
                        {(["leaders", "followers"] as const).map((role) => (
                          <td key={role} className="px-2 py-0.5">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              inputMode="numeric"
                              aria-label={`Heat ${index + 1} ${role}`}
                              value={sizes[role][index] ?? 0}
                              onChange={(event) => setSize(role, index, event.target.value)}
                              className="w-16 rounded border border-gray-300 px-2 py-0.5 text-center"
                            />
                          </td>
                        ))}
                        <td className="px-2 text-gray-600">
                          {heat ? (extra === 0 ? "none" : `${extra} ${heat.leaders.length > judgedCount(heat.leaders) ? "leader" : "follower"}${extra === 1 ? "" : "s"}`) : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {sizeProblems.length > 0 ? (
                <ul className="list-disc pl-5 text-sm text-red-700" aria-label="Heat size problems">
                  {sizeProblems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              ) : null}
              {fallback ? (
                <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  There are too few {fallback} to fill the earlier heats, so the {fallback} are spread evenly and get redancers in every heat
                  that is short. Change the numbers if you want it another way.
                </p>
              ) : null}
              <p className="text-xs text-gray-500">
                {fallback ? "" : "Earlier heats fill up, so redancers are only in the last heat. "}Change a number to move dancers between heats. Only the role
                with fewer dancers in a heat gets redancers, and one heat never does.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onSave()}
                  disabled={busy || !draft || draftIsSaved}
                  className="rounded bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busy ? "Saving…" : draftIsSaved ? "Heats saved" : heats.length > 0 ? "Replace saved heats" : "Save heats"}
                </button>
                <button type="button" onClick={() => choose(heatCount)} className="text-sm text-gray-600 underline">
                  Reset to default split
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {draft && !draftIsSaved ? <HeatList title="Preview, not saved yet" heats={draft} /> : null}

      {sheet ? (
        <div className="space-y-3">
          <div className="space-y-2 rounded border border-gray-200 p-3" aria-label="Share heats">
            <h3 className="font-semibold">Share with competitors</h3>
            <p className="text-sm text-gray-600">
              A public page with each heat&apos;s bibs and names, for the main chat. It shows no scores or results and opens nothing a judge or emcee link can.
            </p>
            {linkUrl ? (
              <div className="flex gap-2">
                <input readOnly value={linkUrl} aria-label="Heat list link" className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <button type="button" onClick={() => void copy("link", linkUrl)} className="rounded border border-gray-300 px-2 py-1 text-xs">
                  {copied === "link" ? "Copied" : "Copy link"}
                </button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void onMakeLink()} disabled={busy} className="rounded border border-gray-300 px-3 py-1 text-sm disabled:opacity-50">
                {linkUrl ? "Make a new link (old one stops working)" : "Make heat list link"}
              </button>
              <button type="button" onClick={() => void copy("text", heatSheetText(sheet))} className="rounded border border-gray-300 px-3 py-1 text-sm">
                {copied === "text" ? "Copied" : "Copy heats as text"}
              </button>
            </div>
          </div>
          <HeatList title={`${heats.length} saved heat${heats.length === 1 ? "" : "s"}`} heats={heats} />
        </div>
      ) : heats.length > 0 ? (
        <HeatList title="Saved heats (out of date)" heats={heats} />
      ) : null}
    </section>
  );
}

function HeatList({ title, heats }: { title: string; heats: Array<{ number: number; leaders: Slots; followers: Slots }> }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600">
        {title}. <span className="rounded bg-amber-100 px-1 font-semibold text-amber-900">R</span> marks a redancer, who is not judged.
      </p>
      {heats.map((heat) => (
        <div key={heat.number} className="rounded border border-gray-200 p-3" aria-label={`Heat ${heat.number}`}>
          <h3 className="font-semibold">Heat {heat.number}</h3>
          <div className="mt-2 grid grid-cols-2 gap-4 text-sm">
            {([
              ["Leaders", heat.leaders],
              ["Followers", heat.followers]
            ] as const).map(([role, slots]) => (
              <div key={role}>
                <h4 className="mb-1 text-xs font-semibold uppercase text-gray-500">
                  {role} ({judgedCount(slots)}
                  {slots.some((s) => s.redancer) ? ` + ${slots.length - judgedCount(slots)} R` : ""})
                </h4>
                <ul className="flex flex-wrap gap-1" aria-label={`Heat ${heat.number} ${role.toLowerCase()}`}>
                  {slots.map((slot) => (
                    <li key={`${slot.bib}-${slot.redancer}`} className={`rounded px-1.5 py-0.5 font-mono ${slot.redancer ? "bg-amber-100 text-amber-900" : "bg-gray-100"}`}>
                      {slot.bib}
                      {slot.redancer ? <span className="ml-0.5 font-sans font-semibold">R</span> : null}
                      {slot.redancer ? <span className="sr-only"> (redancer)</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
