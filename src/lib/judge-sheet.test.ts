import { describe, expect, it } from "vitest";
import type { AccessView } from "@/data/access";
import { adjustTenths, buildRoleSheet, listRows, sortRows, sheetMarks, submitProblems, tapToTenths } from "./judge-sheet";

const view = {
  competitors: [
    { id: "l1", bib: "1", role: "leader", name: "" },
    { id: "l2", bib: "2", role: "leader", name: "" },
    { id: "l3", bib: "3", role: "leader", name: "" }
  ],
  heats: [
    { role: "leader", heatNumber: 2, slot: 1, competitorId: "l3", redancer: false },
    { role: "leader", heatNumber: 2, slot: 2, competitorId: "l1", redancer: true },
    { role: "leader", heatNumber: 1, slot: 2, competitorId: "l2", redancer: false },
    { role: "leader", heatNumber: 1, slot: 1, competitorId: "l1", redancer: false }
  ]
} as unknown as AccessView;

describe("judge sheet", () => {
  it("turns a tap position into tenths, clamped to the row", () => {
    expect(tapToTenths(150, 300)).toBe(500);
    expect(tapToTenths(-5, 300)).toBe(0);
    expect(tapToTenths(400, 300)).toBe(1000);
    expect(tapToTenths(100, 300)).toBe(333);
  });

  it("lists heats with redancers and every dancer once", () => {
    const sheet = buildRoleSheet(view, "leader");
    expect(sheet.heats.map((h) => h.rows.map((r) => `${r.bib}${r.redancer ? "R" : ""}`))).toEqual([["1", "2"], ["3", "1R"]]);
    expect(sheet.dancers.map((d) => `${d.bib}@${d.heatNumber}`)).toEqual(["1@1", "2@1", "3@2"]);
  });

  it("colours by Yes and Alternate counts and blocks submission on missing scores and boundary ties", () => {
    const sheet = buildRoleSheet(view, "leader");
    const scores = new Map([["l1", 900], ["l2", 800]]);
    const marks = sheetMarks(sheet, scores, 1, 1);
    expect(marks.status.get("l1")).toBe("yes");
    expect(marks.status.get("l2")).toBe("alt");
    expect(submitProblems(sheet, scores, marks, false)).toEqual(["1 dancer still needs a score."]);

    const tied = new Map([["l1", 900], ["l2", 900], ["l3", 100]]);
    const tiedMarks = sheetMarks(sheet, tied, 1, 1);
    expect(submitProblems(sheet, tied, tiedMarks, false)).toEqual(["Equal scores across a callback boundary: 1, 2."]);
    expect(submitProblems(sheet, tied, tiedMarks, true)).toEqual(["Chief judge scores cannot tie: 1, 2."]);
  });

  it("lets a regular judge tie inside one band", () => {
    const sheet = buildRoleSheet(view, "leader");
    const scores = new Map([["l1", 900], ["l2", 100], ["l3", 100]]);
    expect(submitProblems(sheet, scores, sheetMarks(sheet, scores, 1, 0), false)).toEqual([]);
  });

  it("fine-adjusts by 0.1 per 6 pixels, clamped", () => {
    expect(adjustTenths(500, 0)).toBe(500);
    expect(adjustTenths(500, 18)).toBe(503);
    expect(adjustTenths(500, -13)).toBe(498);
    expect(adjustTenths(5, -600)).toBe(0);
    expect(adjustTenths(995, 600)).toBe(1000);
  });

  it("sorts by bib, or by score with unscored last and redancers at the very bottom", () => {
    const rows = [
      { bib: "10", redancer: false },
      { bib: "2", redancer: false },
      { bib: "3", redancer: false },
      { bib: "1", redancer: true },
      { bib: "4", redancer: false }
    ];
    const scores = new Map([["10", 300], ["3", 700], ["4", 300], ["1", 999]]);
    const get = { key: (r: { bib: string }) => r.bib, score: (r: { bib: string }) => scores.get(r.bib), last: (r: { redancer: boolean }) => r.redancer };
    expect(sortRows(rows, "bib", get).map((r) => r.bib)).toEqual(["2", "3", "4", "10", "1"]);
    expect(sortRows(rows, "score", get).map((r) => r.bib)).toEqual(["3", "4", "10", "2", "1"]);
  });

  it("filters list modes: to do and conflicts skip redancers", () => {
    const rows = [
      { bib: "1", redancer: false },
      { bib: "2", redancer: false },
      { bib: "3", redancer: false },
      { bib: "4", redancer: true }
    ];
    const scores = new Map([["1", 500], ["3", 500]]);
    const get = {
      key: (r: { bib: string }) => r.bib,
      score: (r: { bib: string }) => scores.get(r.bib),
      last: (r: { redancer: boolean }) => r.redancer,
      tied: (r: { bib: string }) => r.bib === "1" || r.bib === "3" || r.bib === "4"
    };
    expect(listRows(rows, "all", get).map((r) => r.bib)).toEqual(["1", "2", "3", "4"]);
    expect(listRows(rows, "ranked", get).map((r) => r.bib)).toEqual(["1", "3", "2", "4"]);
    expect(listRows(rows, "todo", get).map((r) => r.bib)).toEqual(["2"]);
    expect(listRows(rows, "conflicts", get).map((r) => r.bib)).toEqual(["1", "3"]);
  });
});
