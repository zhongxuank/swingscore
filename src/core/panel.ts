import type { RoundKind } from "./round-rules";

export type JudgeAssignment = "leaders" | "followers" | "both";
export type PanelRole = "leaders" | "followers";

export interface PanelJudge {
  id: string;
  name: string;
  /** Callback rounds: which role the judge scores. Ignored in a final, where every judge scores couples. */
  assignment: JudgeAssignment;
  /** A practice judge: never counted, never needed for a complete panel. */
  isMock?: boolean;
}

export interface Panel {
  judges: PanelJudge[];
  chiefJudge: { name: string } | null;
  /** Whether the chief judge's score counts as part of the panel. Off by default. */
  chiefJudgeCounts: boolean;
}

/** Callback rounds: the fewest judges per role, not counting the chief judge or practice judges. */
export const MIN_JUDGES_PER_ROLE = 2;

const realJudges = (panel: Panel) => panel.judges.filter((judge) => !judge.isMock);

/** Judges whose scores count for one role in a callback round. A chief judge who counts is in both roles. */
export function countedJudges(panel: Panel, role: PanelRole): Array<{ id: string; name: string }> {
  const scoring = realJudges(panel).filter((judge) => judge.assignment === role || judge.assignment === "both");
  const chief = panel.chiefJudge && panel.chiefJudgeCounts ? [{ id: "chief", name: panel.chiefJudge.name }] : [];
  return [...scoring, ...chief].map(({ id, name }) => ({ id, name }));
}

/** Returns what is wrong with a round's panel, in plain words. An empty list means the panel can be confirmed. */
export function validatePanel(kind: RoundKind, panel: Panel): string[] {
  const problems: string[] = [];
  if (panel.judges.some((judge) => judge.name.trim() === "") || (panel.chiefJudge && panel.chiefJudge.name.trim() === "")) {
    problems.push("Every judge needs a name.");
  }

  if (kind === "callback") {
    if (!panel.chiefJudge) problems.push("Add a chief judge.");
    for (const role of ["leaders", "followers"] as const) {
      const count = realJudges(panel).filter((judge) => judge.assignment === role || judge.assignment === "both").length;
      if (count < MIN_JUDGES_PER_ROLE) {
        const more = MIN_JUDGES_PER_ROLE - count;
        problems.push(
          `Add ${more} more judge${more === 1 ? "" : "s"} for ${role}. A prelim needs at least ${MIN_JUDGES_PER_ROLE} per role, not counting the chief judge or practice judges.`
        );
      }
    }
    return problems;
  }

  const counted = realJudges(panel).length + (panel.chiefJudge && panel.chiefJudgeCounts ? 1 : 0);
  if (counted < 3) problems.push(`A final needs at least 3 counted judges. It has ${counted}.`);
  else if (counted % 2 === 0) problems.push(`The counted panel must be an odd number of judges. It has ${counted}.`);
  return problems;
}
