import { describe, expect, it } from "vitest";
import { COMPETITOR_TEMPLATE_CSV, parseCompetitorLines, parseCompetitorSheet } from "./parse-competitors";

describe("parseCompetitorLines", () => {
  it("reads bib, role and name separated by spaces, commas or tabs", () => {
    const { competitors, problems } = parseCompetitorLines("101 L Ann Lee\n201, follower, Bo\n\n102\tLead\n");
    expect(problems).toEqual([]);
    expect(competitors).toEqual([
      { bib: "101", role: "leader", name: "Ann Lee" },
      { bib: "201", role: "follower", name: "Bo" },
      { bib: "102", role: "leader", name: "" }
    ]);
  });

  it("uses the default role for lines without one", () => {
    expect(parseCompetitorLines("7\n8 Cy Dee", "follower").competitors).toEqual([
      { bib: "7", role: "follower", name: "" },
      { bib: "8", role: "follower", name: "Cy Dee" }
    ]);
  });

  it("reports lines with no role when there is no default", () => {
    const { competitors, problems } = parseCompetitorLines("7 L\n8 Cy");
    expect(competitors).toHaveLength(1);
    expect(problems).toEqual(['Line 2 ("8 Cy"): No role. Add Leader or Follower (L or F).']);
  });
});

describe("parseCompetitorSheet", () => {
  it("reads cells copied from Google Sheets with a heading row, in any column order", () => {
    const pasted = "Name\tRole\tBib\nAnn Lee\tLeader\t101\nBo Tan\tFollower\t201\n";
    const sheet = parseCompetitorSheet(pasted);
    expect(sheet.hasHeader).toBe(true);
    expect(sheet.rows.map(({ bib, role, name, problem }) => ({ bib, role, name, problem }))).toEqual([
      { bib: "101", role: "leader", name: "Ann Lee", problem: undefined },
      { bib: "201", role: "follower", name: "Bo Tan", problem: undefined }
    ]);
  });

  it("joins first and last name columns and ignores columns it doesn't know", () => {
    const pasted = "Timestamp\tFirst name\tLast name\tEmail\tLead/Follow\tBib #\n1/1\tAnn\tLee\ta@x.test\tLead\t7";
    expect(parseCompetitorLines(pasted).competitors).toEqual([{ bib: "7", role: "leader", name: "Ann Lee" }]);
  });

  it("finds the bib and role in any order without headings", () => {
    expect(parseCompetitorLines("Ann Lee\tL\t101\nFollower, Bo Tan, 201").competitors).toEqual([
      { bib: "101", role: "leader", name: "Ann Lee" },
      { bib: "201", role: "follower", name: "Bo Tan" }
    ]);
  });

  it("flags each bad row and keeps the good ones", () => {
    const sheet = parseCompetitorSheet("Bib\tRole\tName\n101\tLeader\tAnn\n\tFollower\tNo Bib\n102\tDancer\tCy\n101\tFollower\tDup\n5\tF\tTaken", null, ["5"]);
    expect(sheet.rows.map((row) => row.problem)).toEqual([
      undefined,
      "No bib. Put a bib number in the row.",
      '"Dancer" is not a role. Use Leader or Follower (L or F).',
      "Bib 101 is already used.",
      "Bib 5 is already used."
    ]);
  });

  it("does not use the default role over a role that was written but not understood", () => {
    expect(parseCompetitorSheet("Bib,Role\n9,Lady", "follower").rows[0].problem).toMatch(/is not a role/);
  });

  it("reads its own template", () => {
    expect(parseCompetitorLines(COMPETITOR_TEMPLATE_CSV)).toEqual({
      competitors: [
        { bib: "101", role: "leader", name: "Example Leader" },
        { bib: "201", role: "follower", name: "Example Follower" }
      ],
      problems: []
    });
  });
});
