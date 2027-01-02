import { describe, expect, it } from "vitest";
import { emptySheetWarning, nextStep, roundSteps, type RoundFacts } from "./round-steps";

const base: RoundFacts = {
  kind: "callback",
  contestId: "c1",
  position: 1,
  entries: 25,
  panelProblems: [],
  heatsSaved: true,
  heatsStale: false,
  couples: 0,
  linkHolders: 6,
  linksMade: 6,
  heatListLink: false,
  sheetsTotal: 6,
  sheetsSubmitted: 0,
  cutsDecided: 0,
  countsSet: true,
  placementsPublished: false,
  nextRoundExists: false
};

const summary = (facts: RoundFacts) => roundSteps(facts).map((s) => `${s.key}:${s.state}`);

describe("roundSteps for a prelim", () => {
  it("lists competitors, counts, panel, heats, links, heat list, scoring, cut and next round", () => {
    expect(
      summary({ ...base, entries: 0, countsSet: false, panelProblems: ["Add a chief judge."], heatsSaved: false, linksMade: 0, sheetsTotal: 0 })
    ).toEqual([
      "competitors:todo",
      "counts:todo",
      "panel:todo",
      "heats:todo",
      "links:todo",
      "heat-list:todo",
      "scoring:waiting",
      "cut:waiting",
      "next-round:todo"
    ]);
  });

  it("skips the optional heat list when picking the next step", () => {
    const steps = roundSteps(base);
    expect(steps.find((s) => s.key === "heat-list")?.optional).toBe(true);
    expect(nextStep(steps)).toMatchObject({ key: "scoring", state: "waiting", detail: "0 of 6 sheets submitted" });
  });

  it("asks for the yes and alternate counts before the panel, and links to the competitors section", () => {
    const steps = roundSteps({ ...base, countsSet: false, panelProblems: ["Add a chief judge."] });
    expect(nextStep(steps)).toMatchObject({ key: "counts", target: { section: "Round settings" } });
    expect(steps[0].target).toEqual({ href: "/contests/c1#competitors" });
  });

  it("points at heats before links, even when the links are already made", () => {
    expect(nextStep(roundSteps({ ...base, heatsSaved: false }))?.key).toBe("heats");
    expect(nextStep(roundSteps({ ...base, heatsStale: true }))).toMatchObject({ key: "heats", detail: "Dancers changed since the heats were saved" });
  });

  it("waits for the previous cut in a later round", () => {
    expect(roundSteps({ ...base, position: 2, entries: 0 })[0]).toMatchObject({ state: "waiting", detail: "Waiting for the chief judge's cut" });
  });

  it("is finished once the next round exists", () => {
    expect(nextStep(roundSteps({ ...base, sheetsSubmitted: 6, cutsDecided: 2, nextRoundExists: true }))).toBeNull();
    expect(nextStep(roundSteps({ ...base, sheetsSubmitted: 6, cutsDecided: 2 }))?.key).toBe("next-round");
  });
});

describe("roundSteps for a final", () => {
  const final: RoundFacts = { ...base, kind: "final", heatsSaved: false, couples: 0 };

  it("lists panel, couples, links, scoring and publish", () => {
    expect(summary(final)).toEqual(["panel:done", "couples:todo", "links:done", "scoring:waiting", "publish:todo"]);
  });

  it("reminds to draw the couples after the links are made", () => {
    expect(nextStep(roundSteps(final))?.key).toBe("couples");
    expect(nextStep(roundSteps({ ...final, couples: 5 }))?.key).toBe("scoring");
    expect(nextStep(roundSteps({ ...final, couples: 5, sheetsSubmitted: 6 }))?.key).toBe("publish");
  });

  it("waits for the finalists before the couples can be drawn", () => {
    expect(nextStep(roundSteps({ ...final, entries: 0 }))).toMatchObject({ key: "couples", state: "waiting", detail: "Waiting for the previous round's cut" });
  });
});

describe("emptySheetWarning", () => {
  it("warns when links would open an empty sheet", () => {
    expect(emptySheetWarning({ kind: "final", heatsSaved: false, heatsStale: false, couples: 0 })).toMatch(/Couples aren't drawn yet/);
    expect(emptySheetWarning({ kind: "final", heatsSaved: false, heatsStale: false, couples: 3 })).toBeNull();
    expect(emptySheetWarning({ kind: "callback", heatsSaved: false, heatsStale: false, couples: 0 })).toMatch(/Heats aren't saved yet/);
    expect(emptySheetWarning({ kind: "callback", heatsSaved: true, heatsStale: true, couples: 0 })).toMatch(/out of date/);
    expect(emptySheetWarning({ kind: "callback", heatsSaved: true, heatsStale: false, couples: 0 })).toBeNull();
  });
});
