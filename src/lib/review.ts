import type { JudgeReview, ReviewMark } from "@/data/access";
import type { DancerRole } from "@/data/types";

type CallbackReview = Extract<JudgeReview, { kind: "callback" }>;
type FinalReview = Extract<JudgeReview, { kind: "final" }>;

export const MARK_LABEL: Record<ReviewMark, string> = { yes: "Yes", alt1: "Alt 1", alt2: "Alt 2", alt3: "Alt 3", no: "–" };

/**
 * How well one judge's Yeses matched who went through in one role. "Accurate" means: of the dancers you gave a
 * Yes, how many went through. `missed` are dancers who went through without your Yes.
 */
export function callbackAccuracy(review: CallbackReview, judgeId: string, role: DancerRole) {
  const entries = review.entries.filter((e) => e.role === role);
  const through = new Set(entries.filter((e) => e.status === "advancing").map((e) => e.competitorId));
  const ids = new Set(entries.map((e) => e.competitorId));
  const yeses = review.marks.filter((m) => m.judgeId === judgeId && m.mark === "yes" && ids.has(m.competitorId)).map((m) => m.competitorId);
  const yesSet = new Set(yeses);
  return {
    yesGiven: yeses.length,
    yesThrough: yeses.filter((id) => through.has(id)).length,
    advancing: through.size,
    missed: entries.filter((e) => through.has(e.competitorId) && !yesSet.has(e.competitorId)).map((e) => e.bib)
  };
}

/** A judge's mark that disagrees with the result: a Yes for someone who did not go through, or a No for someone who did. */
export function markDisagrees(mark: ReviewMark | undefined, status: "advancing" | "alternate" | "out"): boolean {
  if (!mark) return false;
  return (mark === "yes" && status === "out") || (mark === "no" && status === "advancing");
}

/** A placing counts as a big difference when it is 2 or more places away from the couple's final place. */
export const BIG_DIFFERENCE = 2;

export function placingDifference(judgePlace: number | undefined, finalPlace: number): number | null {
  return judgePlace === undefined ? null : judgePlace - finalPlace;
}

/** How close one judge's placings were to the result: couples within 1 place, and the big differences. */
export function finalAgreement(review: FinalReview, judgeId: string) {
  const mine = new Map(review.placings.filter((p) => p.judgeId === judgeId).map((p) => [p.coupleId, p.place]));
  let close = 0;
  let big = 0;
  for (const couple of review.couples) {
    const diff = placingDifference(mine.get(couple.coupleId), couple.place);
    if (diff === null) continue;
    if (Math.abs(diff) <= 1) close += 1;
    if (Math.abs(diff) >= BIG_DIFFERENCE) big += 1;
  }
  return { close, big, total: mine.size };
}
