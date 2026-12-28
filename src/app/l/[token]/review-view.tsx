"use client";

import type { JudgeReview, ReviewJudge } from "@/data/access";
import type { DancerRole } from "@/data/types";
import { BIG_DIFFERENCE, callbackAccuracy, finalAgreement, MARK_LABEL, markDisagrees, placingDifference } from "@/lib/review";

const ROLE_TITLE: Record<DancerRole, string> = { leader: "Leaders", follower: "Followers" };
const MARK_STYLE = { yes: "bg-green-100 text-green-900", alt1: "bg-yellow-100 text-yellow-900", alt2: "bg-yellow-100 text-yellow-900", alt3: "bg-yellow-100 text-yellow-900", no: "text-gray-400" } as const;

function judgeLabel(judge: ReviewJudge) {
  if (judge.isYou) return judge.isMock ? "You (practice)" : "You";
  return judge.isChief ? `${judge.name} (CJ)` : judge.name;
}

/** The judge's look back at a decided round: who went through, and every judge's mark or placing. No raw scores. */
export function ReviewView({ review, onSheet, tabs }: { review: JudgeReview; onSheet: () => void; tabs?: React.ReactNode }) {
  return (
    <main className="space-y-5 pb-8">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-gray-200 bg-white px-2 py-1.5">
        {tabs}
        <p className="min-w-0 flex-1 truncate text-sm font-medium">Results</p>
        {tabs ? null : (
          <button type="button" onClick={onSheet} className="h-8 shrink-0 rounded border border-gray-300 px-2.5 text-sm">
            My sheet
          </button>
        )}
      </div>
      <div className="space-y-5 px-3">{review.kind === "callback" ? <CallbackReview review={review} /> : <FinalReview review={review} />}</div>
    </main>
  );
}

function CallbackReview({ review }: { review: Extract<JudgeReview, { kind: "callback" }> }) {
  const me = review.judges.find((j) => j.isYou);
  const markOf = new Map(review.marks.map((m) => [`${m.judgeId}:${m.competitorId}`, m.mark]));
  return (
    <>
      {review.roles.map((role) => {
        const entries = review.entries.filter((e) => e.role === role);
        const judges = review.judges.filter((j) => review.marks.some((m) => m.judgeId === j.id && entries.some((e) => e.competitorId === m.competitorId)));
        const accuracy = me ? callbackAccuracy(review, me.id, role) : null;
        return (
          <section key={role} aria-label={`${ROLE_TITLE[role]} review`} className="space-y-2">
            <h2 className="text-lg font-semibold">
              {ROLE_TITLE[role]} <span className="text-sm font-normal text-gray-600">{accuracy?.advancing} through</span>
            </h2>
            {accuracy && accuracy.yesGiven > 0 ? (
              <p className="rounded bg-gray-50 px-3 py-2 text-sm">
                <strong>
                  {accuracy.yesThrough} of your {accuracy.yesGiven} Yes marks
                </strong>{" "}
                went through.
                {accuracy.missed.length > 0 ? ` Through without your Yes: ${accuracy.missed.join(", ")}.` : ""}
              </p>
            ) : null}
            <div className="overflow-x-auto rounded border border-gray-200">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-600">
                  <tr>
                    <th className="px-2 py-1 text-left">Result</th>
                    <th className="px-2 py-1 text-left">Dancer</th>
                    {judges.map((j) => (
                      <th key={j.id} className={`border-l border-gray-200 px-2 py-1 text-center whitespace-nowrap ${j.isYou ? "bg-blue-50 text-blue-900" : ""}`}>
                        {judgeLabel(j)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.competitorId} className={`border-t border-gray-100 ${e.status === "advancing" ? "" : "text-gray-600"}`}>
                      <td className="px-2 py-1 whitespace-nowrap">
                        <span
                          className={`rounded px-1.5 py-0.5 text-xs ${e.status === "advancing" ? "bg-green-100 text-green-900" : e.status === "alternate" ? "bg-yellow-100 text-yellow-900" : "text-gray-500"}`}
                        >
                          {e.status === "advancing" ? "In" : e.status === "alternate" ? `Alt ${e.alternateOrder}` : "Out"}
                        </span>
                      </td>
                      <td className="px-2 py-1 whitespace-nowrap">
                        <span className="font-mono font-semibold">{e.bib}</span> {e.name}
                      </td>
                      {judges.map((j) => {
                        const mark = markOf.get(`${j.id}:${e.competitorId}`);
                        const off = j.isYou && markDisagrees(mark, e.status);
                        return (
                          <td key={j.id} className={`border-l border-gray-200 px-2 py-1 text-center ${j.isYou ? "bg-blue-50/50" : ""}`}>
                            {mark ? (
                              <span className={`rounded px-1.5 py-0.5 text-xs ${MARK_STYLE[mark]} ${off ? "ring-2 ring-amber-500" : ""}`}>{MARK_LABEL[mark]}</span>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="text-xs text-gray-500">An orange ring marks your Yes for someone who went out, or your No for someone who went through. Scores stay private: only marks are shown.</p>
    </>
  );
}

function FinalReview({ review }: { review: Extract<JudgeReview, { kind: "final" }> }) {
  const me = review.judges.find((j) => j.isYou);
  const placeOf = new Map(review.placings.map((p) => [`${p.judgeId}:${p.coupleId}`, p.place]));
  const judges = review.judges.filter((j) => review.placings.some((p) => p.judgeId === j.id));
  const agreement = me ? finalAgreement(review, me.id) : null;
  return (
    <section aria-label="Final review" className="space-y-2">
      <h2 className="text-lg font-semibold">Final placements</h2>
      {agreement && agreement.total > 0 ? (
        <p className="rounded bg-gray-50 px-3 py-2 text-sm">
          <strong>
            Your placings were within 1 place of the result for {agreement.close} of {agreement.total} couples.
          </strong>
          {agreement.big > 0 ? ` ${agreement.big} ${agreement.big === 1 ? "was" : "were"} ${BIG_DIFFERENCE} or more places off.` : ""}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded border border-gray-200">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="px-2 py-1 text-left">Place</th>
              <th className="px-2 py-1 text-left">Couple</th>
              {judges.map((j) => (
                <th key={j.id} className={`border-l border-gray-200 px-2 py-1 text-center whitespace-nowrap ${j.isYou ? "bg-blue-50 text-blue-900" : ""}`}>
                  {judgeLabel(j)}
                  {j.counts === false && !j.isMock ? <span className="block font-normal">not counted</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {review.couples.map((c) => (
              <tr key={c.coupleId} className="border-t border-gray-100">
                <td className="px-2 py-1 font-semibold">{c.place}</td>
                <td className="px-2 py-1 whitespace-nowrap">
                  <span className="font-mono font-semibold">{c.leaderBib}</span> {c.leaderName}
                  <span className="text-gray-400"> & </span>
                  <span className="font-mono font-semibold">{c.followerBib}</span> {c.followerName}
                </td>
                {judges.map((j) => {
                  const place = placeOf.get(`${j.id}:${c.coupleId}`);
                  const diff = placingDifference(place, c.place);
                  const big = diff !== null && Math.abs(diff) >= BIG_DIFFERENCE;
                  return (
                    <td
                      key={j.id}
                      className={`border-l border-gray-200 px-2 py-1 text-center tabular-nums ${big ? "bg-amber-100 font-semibold text-amber-900" : ""} ${j.isYou && !big ? "bg-blue-50/50" : ""}`}
                      title={diff ? `${diff > 0 ? "+" : ""}${diff} from the result` : undefined}
                    >
                      {place}
                      {big ? <span className="ml-1 text-xs font-normal">({diff! > 0 ? "+" : ""}{diff})</span> : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Each column is that judge&apos;s placing. Orange cells are {BIG_DIFFERENCE} or more places from the final result. Scores stay private: only placings are shown.</p>
    </section>
  );
}
