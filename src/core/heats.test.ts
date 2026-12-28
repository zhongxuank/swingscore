import { describe, expect, it } from "vitest";
import { buildHeats, checkHeatSizes, defaultHeatSizes, evenSplit, fillSplit, heatCountProblem, suggestedHeatCounts, type Heat } from "./heats";

const bibs = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const judged = (slots: Heat["leaders"]) => slots.filter((s) => !s.redancer).map((s) => s.bib);
const redancers = (slots: Heat["leaders"]) => slots.filter((s) => s.redancer).map((s) => s.bib);

describe("splits and heat counts", () => {
  it("splits evenly, or fills earlier heats first", () => {
    expect(evenSplit(70, 4)).toEqual([18, 18, 17, 17]);
    expect(fillSplit(13, 2)).toEqual([7, 6]);
    expect(fillSplit(13, 3)).toEqual([5, 5, 3]);
    expect(fillSplit(70, 4)).toEqual([18, 18, 18, 16]);
    // Filling 9 over 4 would leave the last heat empty, so it splits evenly.
    expect(fillSplit(9, 4)).toEqual([3, 2, 2, 2]);
  });

  it("offers 1 heat, then 2 up to the larger role over 10, moved up to the fewest heats that work", () => {
    expect(suggestedHeatCounts(12, 13)).toEqual([1, 2]);
    expect(suggestedHeatCounts(5, 13)).toEqual([1, 3]);
    expect(suggestedHeatCounts(8, 6)).toEqual([1]);
    expect(suggestedHeatCounts(0, 0)).toEqual([1]);
    expect(suggestedHeatCounts(70, 80)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("refuses more of one role in a heat than the other role has", () => {
    expect(heatCountProblem(5, 13, 2)).toBe("With 5 leaders, a heat can hold at most 5 followers, so use 1 heat or at least 3.");
    expect(heatCountProblem(5, 13, 1)).toBeNull();
    expect(heatCountProblem(5, 13, 3)).toBeNull();
    expect(() => buildHeats({ leaders: bibs(1, 5), followers: bibs(101, 113), heatCount: 2 })).toThrow(/at least 3/);
    expect(checkHeatSizes({ leaders: [5, 0], followers: [7, 6] }, 2, 5, 13)).toEqual([
      "Heat 1 has 7 followers, but there are only 5 leaders to dance with them.",
      "Heat 2 has 6 followers, but there are only 5 leaders to dance with them."
    ]);
  });
});

describe("defaultHeatSizes", () => {
  it("fills the earlier heats for both roles, so the smaller role's redancers come after their own heat", () => {
    expect(defaultHeatSizes(12, 13, 2)).toEqual({ leaders: [7, 5], followers: [7, 6] });
    expect(defaultHeatSizes(70, 80, 4)).toEqual({ leaders: [20, 20, 20, 10], followers: [20, 20, 20, 20] });
    expect(defaultHeatSizes(12, 12, 2)).toEqual({ leaders: [6, 6], followers: [6, 6] });
    expect(defaultHeatSizes(5, 13, 1)).toEqual({ leaders: [5], followers: [13] });
  });

  it("leaves later heats to redancers when the smaller role runs out", () => {
    expect(defaultHeatSizes(5, 13, 3)).toEqual({ leaders: [5, 0, 0], followers: [5, 5, 3] });
    expect(defaultHeatSizes(7, 13, 2)).toEqual({ leaders: [7, 0], followers: [7, 6] });
  });
});

describe("buildHeats by number of heats", () => {
  it("13 followers and 12 leaders in 1 heat: everyone on the floor, no redancers", () => {
    const [heat, ...rest] = buildHeats({ leaders: bibs(1, 12), followers: bibs(101, 113), heatCount: 1 });
    expect(rest).toEqual([]);
    expect(heat.leaders).toHaveLength(12);
    expect(heat.followers).toHaveLength(13);
    expect([...heat.leaders, ...heat.followers].some((s) => s.redancer)).toBe(false);
  });

  it("13 followers and 12 leaders in 2 heats: 7 and 7 in heat 1, the one redancer in the last heat", () => {
    const heats = buildHeats({ leaders: bibs(1, 12), followers: bibs(101, 113), heatCount: 2 });
    expect(heats.map((h) => judged(h.followers).length)).toEqual([7, 6]);
    expect(heats.map((h) => judged(h.leaders).length)).toEqual([7, 5]);
    expect(redancers(heats[0].leaders)).toEqual([]);
    // The redancer has already danced their own heat.
    expect(redancers(heats[1].leaders)).toEqual(["1"]);
    expect(heats.flatMap((h) => redancers(h.followers))).toEqual([]);
  });

  it("puts redancers only in the last heat for any number of heats when the roles allow it", () => {
    const heats = buildHeats({ leaders: bibs(1, 65), followers: bibs(101, 180), heatCount: 4 });
    expect(heats.map((h) => redancers(h.leaders).length)).toEqual([0, 0, 0, 15]);
    expect(redancers(heats[3].leaders)).toEqual(bibs(1, 15));
  });

  it("5 leaders and 13 followers in 3 heats: all leaders judged in heat 1, redancers in heats 2 and 3", () => {
    const heats = buildHeats({ leaders: bibs(1, 5), followers: bibs(101, 113), heatCount: 3 });
    expect(heats.map((h) => judged(h.followers).length)).toEqual([5, 5, 3]);
    expect(heats.map((h) => judged(h.leaders))).toEqual([bibs(1, 5), [], []]);
    expect(heats.map((h) => redancers(h.leaders))).toEqual([[], bibs(1, 5), bibs(1, 3)]);
  });

  it("7 leaders and 13 followers in 2 heats: heat 2's leaders are all redancers", () => {
    const heats = buildHeats({ leaders: bibs(1, 7), followers: bibs(101, 113), heatCount: 2 });
    expect(judged(heats[1].leaders)).toEqual([]);
    expect(redancers(heats[1].leaders)).toEqual(bibs(1, 6));
  });

  it("never tops up the role that already has more dancers in a heat", () => {
    // 12 leaders and 11 followers at most 7 per heat used to give the last heat 6 followers plus a redancer.
    const heats = buildHeats({ leaders: bibs(1, 12), followers: bibs(101, 111), maxPerHeat: 7 });
    expect(heats.map((h) => [judged(h.leaders).length, judged(h.followers).length])).toEqual([
      [6, 6],
      [6, 5]
    ]);
    expect(heats.flatMap((h) => redancers(h.leaders))).toEqual([]);
    expect(redancers(heats[0].followers)).toEqual([]);
    expect(redancers(heats[1].followers)).toEqual(["101"]);
  });

  it("takes redancers from heats already danced before later ones", () => {
    // A hand-set split that leaves heat 1 short: its redancer has to come from heat 2.
    const heats = buildHeats({ leaders: bibs(1, 4), followers: bibs(101, 106), heatCount: 3, sizes: { leaders: [1, 2, 1], followers: [2, 2, 2] } });
    expect(redancers(heats[0].leaders)).toEqual(["2"]);
    expect(redancers(heats[2].leaders)).toEqual(["1"]);
  });

  it("uses a hand-set split and tops up from it", () => {
    const heats = buildHeats({
      leaders: bibs(1, 12),
      followers: bibs(101, 113),
      heatCount: 2,
      sizes: { leaders: [8, 4], followers: [8, 5] }
    });
    expect(heats.map((h) => judged(h.leaders).length)).toEqual([8, 4]);
    expect(redancers(heats[1].leaders)).toEqual(["1"]);
    expect(heats.flatMap((h) => redancers(h.followers))).toEqual([]);
  });

  it("refuses a hand-set split that does not add up", () => {
    expect(() =>
      buildHeats({ leaders: bibs(1, 4), followers: bibs(101, 104), heatCount: 2, sizes: { leaders: [3, 3], followers: [2, 2] } })
    ).toThrow(/add up to 6, but there are 4/);
    expect(checkHeatSizes({ leaders: [2], followers: [2, 2] }, 2, 4, 4)).toEqual(["Give a number of leaders for each of the 2 heats."]);
  });
});

describe("buildHeats by max per heat", () => {
  it("makes 4 heats for 70 leaders and 80 followers at 20 per heat, topping up only the leaders", () => {
    const heats = buildHeats({ leaders: bibs(1, 70), followers: bibs(101, 180), maxPerHeat: 20 });
    expect(heats).toHaveLength(4);
    expect(heats.map((h) => h.leaders.length)).toEqual([20, 20, 20, 20]);
    expect(heats.map((h) => h.followers.length)).toEqual([20, 20, 20, 20]);
    expect(heats.map((h) => judged(h.leaders).length)).toEqual([20, 20, 20, 10]);
    expect(heats.flatMap((h) => redancers(h.followers))).toEqual([]);
  });

  it("fills heats in bib order, even when bibs are given out of order", () => {
    const heats = buildHeats({ leaders: ["10", "2", "1"], followers: ["30", "20"], maxPerHeat: 2 });
    expect(heats[0].leaders.map((s) => s.bib)).toEqual(["1", "2"]);
    expect(judged(heats[1].leaders)).toEqual(["10"]);
  });

  it("judges every dancer exactly once and never lists a dancer twice in one heat", () => {
    const heats = buildHeats({ leaders: bibs(1, 30), followers: bibs(101, 180), maxPerHeat: 20 });
    expect(heats).toHaveLength(4);
    expect(heats.flatMap((h) => judged(h.leaders)).sort()).toEqual(bibs(1, 30).sort());
    for (const heat of heats) {
      expect(heat.leaders).toHaveLength(20);
      expect(new Set(heat.leaders.map((s) => s.bib)).size).toBe(20);
    }
  });

  it("spreads redancers so nobody redances twice before everyone has redanced once", () => {
    const heats = buildHeats({ leaders: bibs(1, 30), followers: bibs(101, 180), maxPerHeat: 20 });
    const counts = new Map<string, number>(bibs(1, 30).map((bib) => [bib, 0]));
    for (const heat of heats) for (const s of heat.leaders) if (s.redancer) counts.set(s.bib, counts.get(s.bib)! + 1);
    // 50 redancer slots over 30 leaders: everyone redances at least once, nobody more than twice.
    expect(Math.min(...counts.values())).toBe(1);
    expect(Math.max(...counts.values())).toBe(2);
  });

  it("uses one heat with no redancers when everyone fits", () => {
    const heats = buildHeats({ leaders: bibs(1, 15), followers: bibs(101, 118), maxPerHeat: 20 });
    expect(heats).toHaveLength(1);
    expect(heats[0].leaders).toHaveLength(15);
    expect(heats[0].leaders.some((s) => s.redancer)).toBe(false);
  });

  it("returns no heats when nobody signed up", () => {
    expect(buildHeats({ leaders: [], followers: [], maxPerHeat: 20 })).toEqual([]);
  });

  it("rejects a heat size or count that is not a whole number of one or more", () => {
    expect(() => buildHeats({ leaders: ["1"], followers: ["2"], maxPerHeat: 0 })).toThrow();
    expect(() => buildHeats({ leaders: ["1"], followers: ["2"], maxPerHeat: 2.5 })).toThrow();
    expect(() => buildHeats({ leaders: ["1"], followers: ["2"], heatCount: 0 })).toThrow();
  });
});
