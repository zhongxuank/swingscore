import type { RoundKind } from "@/core/round-rules";

export type StepState = "done" | "todo" | "waiting";

export interface RoundStep {
  key: string;
  label: string;
  state: StepState;
  /** A short note, such as "4 of 6 made" or the first panel problem. */
  detail?: string;
  /** Optional steps never count as missing and are never the next step. */
  optional?: boolean;
  /** The section this step is done in: its aria-label on the round page, or a page address. */
  target: { section: string } | { href: string };
}

/** What the round page knows, all read from saved data so the steps are right after a reload. */
export interface RoundFacts {
  kind: RoundKind;
  contestId: string;
  /** 1 for the first round, whose dancers are the contest's competitors. */
  position: number;
  entries: number;
  panelProblems: string[];
  /** Callback rounds: saved heats exist and match the dancers in the round now. */
  heatsSaved: boolean;
  heatsStale: boolean;
  /** Finals: saved couples. */
  couples: number;
  /** Judges (chief included) plus the emcee, and how many of them have a live link. */
  linkHolders: number;
  linksMade: number;
  heatListLink: boolean;
  /** Sheets of counted (not practice) judges. */
  sheetsTotal: number;
  sheetsSubmitted: number;
  /** Callback rounds: the yes and alternate counts are both filled in. Always true for finals. */
  countsSet: boolean;
  /** Callback rounds: roles whose cut is decided (0 to 2). */
  cutsDecided: number;
  placementsPublished: boolean;
  nextRoundExists: boolean;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The setup and running steps of a round, in order. */
export function roundSteps(f: RoundFacts): RoundStep[] {
  const steps: RoundStep[] = [];
  const panel: RoundStep = {
    key: "panel",
    label: "Set up the panel",
    state: f.panelProblems.length === 0 ? "done" : "todo",
    detail: f.panelProblems[0],
    target: { section: "Panel" }
  };
  const links: RoundStep = {
    key: "links",
    label: "Make the private links",
    state: f.linkHolders > 0 && f.linksMade >= f.linkHolders ? "done" : "todo",
    detail: f.linkHolders === 0 ? undefined : `${f.linksMade} of ${f.linkHolders} made`,
    target: { section: "Private links" }
  };
  const scoring: RoundStep = {
    key: "scoring",
    label: "Judges score and submit",
    state: f.sheetsTotal > 0 && f.sheetsSubmitted >= f.sheetsTotal ? "done" : "waiting",
    detail: f.sheetsTotal === 0 ? undefined : `${f.sheetsSubmitted} of ${plural(f.sheetsTotal, "sheet")} submitted`,
    target: { section: "Judge progress" }
  };

  if (f.kind === "callback") {
    steps.push(
      f.position === 1
        ? {
            key: "competitors",
            label: "Add competitors",
            state: f.entries > 0 ? "done" : "todo",
            detail: f.entries > 0 ? plural(f.entries, "dancer") : undefined,
            target: { href: `/contests/${f.contestId}#competitors` }
          }
        : {
            key: "competitors",
            label: "Dancers from the last cut",
            state: f.entries > 0 ? "done" : "waiting",
            detail: f.entries > 0 ? plural(f.entries, "dancer") : "Waiting for the chief judge's cut",
            target: { href: `/contests/${f.contestId}` }
          },
      {
        key: "counts",
        label: "Set yes and alternates per judge",
        state: f.countsSet ? "done" : "todo",
        target: { section: "Round settings" }
      },
      panel,
      {
        key: "heats",
        label: "Save the heats",
        state: f.heatsSaved && !f.heatsStale ? "done" : "todo",
        detail: f.heatsStale ? "Dancers changed since the heats were saved" : undefined,
        target: { section: "Heats" }
      },
      links,
      {
        key: "heat-list",
        label: "Share the heat list",
        state: f.heatListLink ? "done" : "todo",
        optional: true,
        target: { section: "Share heats" }
      },
      scoring,
      {
        key: "cut",
        label: "Chief judge decides the cut",
        state: f.cutsDecided >= 2 ? "done" : "waiting",
        detail: f.cutsDecided === 1 ? "1 of 2 roles decided" : undefined,
        target: { section: "Callback results" }
      },
      {
        key: "next-round",
        label: "Start the next round",
        state: f.nextRoundExists ? "done" : "todo",
        target: { section: "Next round" }
      }
    );
    return steps;
  }

  steps.push(
    panel,
    {
      key: "couples",
      label: "Draw and save the couples",
      state: f.couples > 0 ? "done" : f.entries === 0 ? "waiting" : "todo",
      detail: f.couples > 0 ? plural(f.couples, "couple") : f.entries === 0 ? "Waiting for the previous round's cut" : undefined,
      target: { section: "Couples" }
    },
    links,
    scoring,
    {
      key: "publish",
      label: "Publish the placements",
      state: f.placementsPublished ? "done" : "todo",
      target: { section: "Final results" }
    }
  );
  return steps;
}

/** The first required step not done yet, or null when the round is finished. */
export function nextStep(steps: RoundStep[]): RoundStep | null {
  return steps.find((step) => !step.optional && step.state !== "done") ?? null;
}

/**
 * Shown where links are copied when judges would open an empty sheet: links made before the heats or couples
 * are saved. Null when there is nothing to warn about.
 */
export function emptySheetWarning(f: Pick<RoundFacts, "kind" | "heatsSaved" | "heatsStale" | "couples">): string | null {
  if (f.kind === "callback") {
    if (!f.heatsSaved) return "Heats aren't saved yet. Judges who open their link now see an empty sheet until you save the heats.";
    if (f.heatsStale) return "The saved heats are out of date. Judges see the old heats until you save them again.";
    return null;
  }
  return f.couples === 0 ? "Couples aren't drawn yet. Judges who open their link now see an empty sheet until you save the couples." : null;
}
