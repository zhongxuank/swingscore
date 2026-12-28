import { describe, expect, it } from "vitest";
import { roleResults } from "@/lib/chief-results";
import { createDemoAccess, demoTokens } from "./demo-access";

const at = (n: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, n)).toISOString();

describe("demo access store", () => {
  it("rejects tokens that are not demo tokens", async () => {
    const demo = createDemoAccess();
    expect(await demo.load("abc")).toBeNull();
  });

  it("runs a whole contest: judge, chief judge cut, final and review", async () => {
    const demo = createDemoAccess();
    const t = demoTokens();

    const judge = await demo.load(t.judge);
    expect(judge?.roles).toEqual(["leader"]);
    const leaders = judge!.competitors.filter((c) => c.role === "leader");
    expect(leaders).toHaveLength(8);

    // Followers are not on the visitor's sheet.
    const follower = judge!.competitors.find((c) => c.role === "follower")!;
    await expect(demo.saveScore(t.judge, follower.id, 500, at(1))).rejects.toThrow("not on this sheet");

    await expect(demo.submitSheet(t.judge, "leader")).rejects.toThrow("still need a score");
    for (const [i, c] of leaders.entries()) await demo.saveScore(t.judge, c.id, 900 - i * 37, at(2));
    await demo.submitSheet(t.judge, "leader");
    expect(demo.progress().judged).toBe(true);
    await expect(demo.saveScore(t.judge, leaders[0].id, 100, at(3))).rejects.toThrow("already submitted");

    // The chief judge sees everyone submitted and decides the default cut.
    const chief = (await demo.load(t.chief))!;
    const data = (await demo.loadRoundScores(t.chief))!;
    expect(await demo.loadRoundScores(t.judge)).toBeNull();
    for (const role of ["leader", "follower"] as const) {
      const r = roleResults(chief, data, role, 5, 2);
      expect(r.waiting).toEqual([]);
      expect(r.cutTie).toBeNull();
      await demo.decideCut(t.chief, role, 5, 2, r.rows);
    }
    expect(demo.progress().cutDecided).toBe(true);

    const review = await demo.loadReview(t.judge);
    expect(review?.kind).toBe("callback");

    // Five couples reach the final; the visitor's placings join two pretend judges.
    const final = (await demo.load(t.final))!;
    expect(final.couples).toHaveLength(5);
    expect(await demo.loadReview(t.final)).toBeNull();
    for (const [i, c] of final.couples.entries()) await demo.saveFinalScore(t.final, c.id, 800 + i * 10, at(4));
    await demo.submitFinalSheet(t.final);
    const result = await demo.loadReview(t.final);
    expect(result?.kind).toBe("final");
    if (result?.kind !== "final") return;
    expect(result.couples.map((c) => c.place)).toEqual([1, 2, 3, 4, 5]);
    expect(result.placings).toHaveLength(15);
  });

  it("sets up the final even if the visitor skips ahead", async () => {
    const demo = createDemoAccess();
    const t = demoTokens();
    const final = (await demo.load(t.final))!;
    expect(final.couples).toHaveLength(5);
    expect(demo.progress()).toMatchObject({ judged: true, cutDecided: true });
  });

  it("keeps each visit apart", async () => {
    const a = createDemoAccess();
    const b = createDemoAccess();
    const t = demoTokens();
    const leader = (await a.load(t.judge))!.competitors.find((c) => c.role === "leader")!;
    await a.saveScore(t.judge, leader.id, 700, at(1));
    expect((await b.load(t.judge))!.scores).toEqual([]);
  });
});
