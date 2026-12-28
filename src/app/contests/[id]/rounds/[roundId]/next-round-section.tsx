"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { checkNewStage, ROUND_STAGES, STAGE_LABELS, type RoundStage } from "@/core/round-rules";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { Round, RoundCut } from "@/data/types";

/**
 * After the chief judge decides a callback round's cut: where the dancers who made it go next. Either the round
 * that already follows this one, or a choice of the Final or another callback round, which takes them as its entries.
 */
export function NextRoundSection({ round }: { round: Round }) {
  const store = useContestStore();
  const router = useRouter();
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const [cuts, setCuts] = useState<RoundCut[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, stored] = await Promise.all([store.listRounds(round.contestId), store.listRoundResults(round.id)]);
      setRounds(list);
      setCuts(stored.cuts);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, [store, round.contestId, round.id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [load]);

  if (!rounds || cuts.length === 0) return null;

  const next = rounds.find((r) => r.position === round.position + 1);
  const stages = rounds.map((r) => r.stage);
  const choices = ROUND_STAGES.filter((stage) => checkNewStage(stages, stage) === null);
  const through = cuts.map((c) => `${c.cut} ${c.role === "leader" ? "leaders" : "followers"}`).join(" and ");

  async function add(stage: RoundStage) {
    setBusy(true);
    setError(null);
    try {
      const added = await store.addRound(round.contestId, stage);
      router.push(`/contests/${round.contestId}/rounds/${added.id}`);
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded border border-green-300 bg-green-50 p-3" aria-label="Next round">
      <h2 className="text-lg font-semibold">Next round</h2>
      <p className="text-sm text-gray-700">{through} go through.</p>
      {next ? (
        <Link
          href={`/contests/${round.contestId}/rounds/${next.id}`}
          className="inline-block rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white"
        >
          Go to the {STAGE_LABELS[next.stage]}
        </Link>
      ) : (
        <div className="flex flex-wrap gap-2">
          {choices.includes("final") ? (
            <button type="button" disabled={busy} onClick={() => void add("final")} className="rounded bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              Continue to the Final
            </button>
          ) : null}
          {choices
            .filter((stage) => stage !== "final")
            .map((stage) => (
              <button key={stage} type="button" disabled={busy} onClick={() => void add(stage)} className="rounded border border-gray-400 bg-white px-4 py-2 text-sm disabled:opacity-50">
                Another round of heats: {STAGE_LABELS[stage]}
              </button>
            ))}
        </div>
      )}
      {next ? null : <p className="text-xs text-gray-600">The new round starts with exactly the dancers who made this cut. You then set its panel and links.</p>}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
