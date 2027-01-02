import type { Panel } from "@/core/panel";
import type { RoundKind } from "@/core/round-rules";
import type { JudgeAssignment, NewRoundJudge, RoundJudge } from "@/data/types";

/** What one judge does in a round, as picked on the panel list. Finals use "both" for every scoring judge. */
export type PanelRole = "chief" | JudgeAssignment;

/** One ticked judge. Judges not in the list are not judging this round. */
export interface PanelChoice {
  name: string;
  role: PanelRole;
  practice: boolean;
}

const key = (name: string) => name.trim().toLowerCase();

export const sameName = (a: string, b: string) => key(a) === key(b);

/** The picker's rows: the contest's judge list, then anyone on the panel who is not on the list (in panel order). */
export function pickerNames(list: string[], choices: PanelChoice[]): string[] {
  const names = [...list];
  for (const choice of choices) if (!names.some((name) => sameName(name, choice.name))) names.push(choice.name);
  return names;
}

/** The role a newly ticked judge gets: in a callback round, whichever role has fewer judges so far (leaders first). */
export function defaultRole(kind: RoundKind, choices: PanelChoice[]): PanelRole {
  if (kind === "final") return "both";
  const count = (role: PanelRole) => choices.filter((c) => !c.practice && (c.role === role || c.role === "both")).length;
  return count("followers") < count("leaders") ? "followers" : "leaders";
}

/**
 * Ticks, changes or unticks one judge. Only one chief judge: picking a new one takes the old one off the round,
 * so the organiser can tick them again in another role if they are judging too.
 */
export function applyChoice(choices: PanelChoice[], name: string, choice: Omit<PanelChoice, "name"> | null): PanelChoice[] {
  let next = choices.filter((c) => !sameName(c.name, name));
  if (!choice) return next;
  if (choice.role === "chief") next = next.filter((c) => c.role !== "chief");
  const index = choices.findIndex((c) => sameName(c.name, name));
  const entry: PanelChoice = { name, role: choice.role, practice: choice.role === "chief" ? false : choice.practice };
  if (index < 0) return [...next, entry];
  // Keep the judge where they were in the list.
  const before = choices.slice(0, index).filter((c) => next.includes(c)).length;
  return [...next.slice(0, before), entry, ...next.slice(before)];
}

/** The saved panel as picker choices. */
export function choicesFromJudges(judges: RoundJudge[]): PanelChoice[] {
  return judges.map((j) => ({ name: j.name, role: j.isChief ? "chief" : j.assignment, practice: j.isMock }));
}

/** The choices as a Panel, for validatePanel. */
export function panelFromChoices(choices: PanelChoice[], chiefJudgeCounts: boolean): Panel {
  const chief = choices.find((c) => c.role === "chief");
  return {
    judges: choices
      .filter((c) => c.role !== "chief")
      .map((c) => ({ id: c.name, name: c.name, assignment: c.role as JudgeAssignment, isMock: c.practice })),
    chiefJudge: chief ? { name: chief.name } : null,
    chiefJudgeCounts
  };
}

export const toNewJudge = (choice: PanelChoice): NewRoundJudge =>
  choice.role === "chief"
    ? { name: choice.name, assignment: "both", isChief: true }
    : { name: choice.name, assignment: choice.role, isMock: choice.practice };

export type PanelChange =
  | { kind: "remove"; judgeId: string }
  | { kind: "update"; judgeId: string; changes: Partial<NewRoundJudge> }
  | { kind: "add"; judge: NewRoundJudge };

/**
 * The store calls that turn the saved panel into the picked one, matched by name. Removals come first and a
 * demoted chief judge is updated before a new one is set, so the one-chief rule holds at every step.
 */
export function panelChanges(saved: RoundJudge[], choices: PanelChoice[]): PanelChange[] {
  const removes: PanelChange[] = [];
  const demotes: PanelChange[] = [];
  const updates: PanelChange[] = [];
  const adds: PanelChange[] = [];
  for (const judge of saved) {
    const choice = choices.find((c) => sameName(c.name, judge.name));
    if (!choice) {
      removes.push({ kind: "remove", judgeId: judge.id });
      continue;
    }
    const role: PanelRole = judge.isChief ? "chief" : judge.assignment;
    if (role === choice.role && judge.isMock === choice.practice) continue;
    const changes: Partial<NewRoundJudge> =
      choice.role === "chief" ? { isChief: true } : { isChief: false, assignment: choice.role, isMock: choice.practice };
    (judge.isChief ? demotes : updates).push({ kind: "update", judgeId: judge.id, changes });
  }
  for (const choice of choices) {
    if (!saved.some((j) => sameName(j.name, choice.name))) adds.push({ kind: "add", judge: toNewJudge(choice) });
  }
  // A new chief judge is added or promoted only after the old one is demoted or removed.
  const chiefLast = (list: PanelChange[]) => [
    ...list.filter((c) => !(c.kind === "add" ? c.judge.isChief : c.kind === "update" && c.changes.isChief)),
    ...list.filter((c) => (c.kind === "add" ? c.judge.isChief : c.kind === "update" && c.changes.isChief))
  ];
  return [...removes, ...demotes, ...chiefLast(updates), ...chiefLast(adds)];
}

const ROLE_WORDS: Record<PanelRole, string> = { chief: "chief judge", leaders: "leaders", followers: "followers", both: "both roles" };

/** A one-line summary of a panel, such as "Chief: Cat · 4 judges · 1 practice". */
export function panelSummary(judges: RoundJudge[]): string {
  if (judges.length === 0) return "No judges yet";
  const chief = judges.find((j) => j.isChief);
  const scoring = judges.filter((j) => !j.isChief && !j.isMock).length;
  const practice = judges.filter((j) => j.isMock).length;
  return [
    chief ? `Chief: ${chief.name}` : "No chief judge",
    `${scoring} judge${scoring === 1 ? "" : "s"}`,
    practice > 0 ? `${practice} practice` : null
  ]
    .filter(Boolean)
    .join(" · ");
}

export const roleWords = (role: PanelRole) => ROLE_WORDS[role];
