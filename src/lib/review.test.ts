import { describe, expect, it } from "vitest";
import type { JudgeReview } from "@/data/access";
import { callbackAccuracy, finalAgreement, markDisagrees, placingDifference } from "./review";

const callback: Extract<JudgeReview, { kind: "callback" }> = {
  kind: "callback",
  roles: ["leader"],
  judges: [],
  entries: [
    { competitorId: "a", bib: "1", name: "", role: "leader", rank: 1, status: "advancing", alternateOrder: null },
    { competitorId: "b", bib: "2", name: "", role: "leader", rank: 2, status: "advancing", alternateOrder: null },
    { competitorId: "c", bib: "3", name: "", role: "leader", rank: 3, status: "alternate", alternateOrder: 1 },
    { competitorId: "d", bib: "4", name: "", role: "leader", rank: 4, status: "out", alternateOrder: null }
  ],
  marks: [
    { judgeId: "me", competitorId: "a", mark: "yes" },
    { judgeId: "me", competitorId: "d", mark: "yes" },
    { judgeId: "me", competitorId: "b", mark: "alt1" },
    { judgeId: "me", competitorId: "c", mark: "no" },
    { judgeId: "other", competitorId: "b", mark: "yes" }
  ]
};

describe("result review", () => {
  it("counts how many of your Yeses went through, and who went through without one", () => {
    expect(callbackAccuracy(callback, "me", "leader")).toEqual({ yesGiven: 2, yesThrough: 1, advancing: 2, missed: ["2"] });
    expect(callbackAccuracy(callback, "other", "leader")).toEqual({ yesGiven: 1, yesThrough: 1, advancing: 2, missed: ["1"] });
  });

  it("flags a Yes for someone out and a No for someone through", () => {
    expect(markDisagrees("yes", "out")).toBe(true);
    expect(markDisagrees("no", "advancing")).toBe(true);
    expect(markDisagrees("alt1", "out")).toBe(false);
    expect(markDisagrees("yes", "alternate")).toBe(false);
    expect(markDisagrees(undefined, "advancing")).toBe(false);
  });

  it("measures final placings against the result, 2 or more places off being a big difference", () => {
    const final: Extract<JudgeReview, { kind: "final" }> = {
      kind: "final",
      judges: [],
      couples: ["x", "y", "z"].map((coupleId, i) => ({ coupleId, place: i + 1, leaderBib: "", leaderName: "", followerBib: "", followerName: "" })),
      placings: [
        { judgeId: "me", coupleId: "x", place: 3 },
        { judgeId: "me", coupleId: "y", place: 1 },
        { judgeId: "me", coupleId: "z", place: 2 }
      ]
    };
    expect(placingDifference(3, 1)).toBe(2);
    expect(placingDifference(undefined, 1)).toBeNull();
    expect(finalAgreement(final, "me")).toEqual({ close: 2, big: 1, total: 3 });
  });
});
