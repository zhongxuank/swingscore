import { describe, expect, it } from "vitest";
import type { RoundJudge } from "@/data/types";
import { applyChoice, choicesFromJudges, defaultRole, panelChanges, panelSummary, pickerNames, type PanelChoice } from "./panel-choices";

const judge = (id: string, name: string, extra: Partial<RoundJudge> = {}): RoundJudge => ({
  id,
  roundId: "r",
  name,
  assignment: "leaders",
  isChief: false,
  isMock: false,
  ...extra
});

describe("panel choices", () => {
  it("lists the judge list first, then panel members not on it", () => {
    const choices: PanelChoice[] = [{ name: "zed", role: "leaders", practice: false }, { name: "Old", role: "both", practice: false }];
    expect(pickerNames(["Cat", "Zed"], choices)).toEqual(["Cat", "Zed", "Old"]);
  });

  it("gives a new callback judge the role with fewer judges, and finals judges both", () => {
    expect(defaultRole("callback", [])).toBe("leaders");
    expect(defaultRole("callback", [{ name: "A", role: "leaders", practice: false }])).toBe("followers");
    expect(defaultRole("callback", [{ name: "A", role: "leaders", practice: true }])).toBe("leaders");
    expect(defaultRole("final", [])).toBe("both");
  });

  it("keeps one chief judge and keeps a judge's place when their role changes", () => {
    let choices: PanelChoice[] = [];
    choices = applyChoice(choices, "Cat", { role: "chief", practice: false });
    choices = applyChoice(choices, "Lee", { role: "leaders", practice: false });
    choices = applyChoice(choices, "Lou", { role: "followers", practice: false });
    choices = applyChoice(choices, "Lee", { role: "both", practice: true });
    expect(choices.map((c) => `${c.name}:${c.role}`)).toEqual(["Cat:chief", "Lee:both", "Lou:followers"]);
    choices = applyChoice(choices, "Lou", { role: "chief", practice: true });
    expect(choices).toEqual([
      { name: "Lee", role: "both", practice: true },
      { name: "Lou", role: "chief", practice: false }
    ]);
    expect(applyChoice(choices, "lee", null).map((c) => c.name)).toEqual(["Lou"]);
  });

  it("turns picks into store calls that never leave two chief judges", () => {
    const saved = [judge("1", "Cat", { isChief: true, assignment: "both" }), judge("2", "Lee"), judge("3", "Lou", { assignment: "followers" })];
    const picked: PanelChoice[] = [
      { name: "Cat", role: "leaders", practice: false },
      { name: "Lee", role: "chief", practice: false },
      { name: "Ann", role: "followers", practice: true }
    ];
    expect(panelChanges(saved, picked)).toEqual([
      { kind: "remove", judgeId: "3" },
      { kind: "update", judgeId: "1", changes: { isChief: false, assignment: "leaders", isMock: false } },
      { kind: "update", judgeId: "2", changes: { isChief: true } },
      { kind: "add", judge: { name: "Ann", assignment: "followers", isMock: true } }
    ]);
    expect(panelChanges(saved, choicesFromJudges(saved))).toEqual([]);
  });

  it("summarises a panel in one line", () => {
    expect(panelSummary([])).toBe("No judges yet");
    expect(panelSummary([judge("1", "Cat", { isChief: true }), judge("2", "Lee"), judge("3", "Pat", { isMock: true })])).toBe(
      "Chief: Cat · 1 judge · 1 practice"
    );
  });
});
