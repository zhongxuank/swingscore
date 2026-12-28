import { describe, expect, it } from "vitest";
import { heatSheetFromRows, heatSheetText } from "./heat-sheet";

describe("heat sheet", () => {
  const sheet = heatSheetFromRows("Novice", "prelim", [
    { heat_number: 2, role: "leader", slot: 1, bib: "3", name: "Cy", redancer: false },
    { heat_number: 1, role: "follower", slot: 1, bib: "101", name: "Bo", redancer: false },
    { heat_number: 1, role: "leader", slot: 2, bib: "2", name: "", redancer: false },
    { heat_number: 1, role: "leader", slot: 1, bib: "1", name: "Ann", redancer: false },
    { heat_number: 2, role: "follower", slot: 1, bib: "101", name: "Bo", redancer: true }
  ]);

  it("groups rows into heats in slot order", () => {
    expect(sheet.heats.map((h) => [h.number, h.leaders.map((d) => d.bib), h.followers.map((d) => d.bib)])).toEqual([
      [1, ["1", "2"], ["101"]],
      [2, ["3"], ["101"]]
    ]);
  });

  it("writes chat text with bibs, names and redance marks", () => {
    expect(heatSheetText(sheet)).toBe(
      [
        "Novice · Prelim heats",
        "*Heat 1*\nLeaders:\n1 Ann\n2\nFollowers:\n101 Bo",
        "*Heat 2*\nLeaders:\n3 Cy\nFollowers:\n101 Bo (redance)",
        "(redance) = dancing again to fill the floor, not judged."
      ].join("\n\n")
    );
  });
});
