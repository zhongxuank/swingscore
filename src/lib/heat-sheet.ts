import { STAGE_LABELS, type RoundStage } from "@/core/round-rules";
import type { DancerRole } from "@/data/types";

/** What the public heat list shows: heats, bibs, names and redancer marks. Nothing else. */
export interface HeatSheet {
  contest: string;
  stage: RoundStage;
  heats: Array<{ number: number; leaders: HeatSheetDancer[]; followers: HeatSheetDancer[] }>;
}

export interface HeatSheetDancer {
  bib: string;
  name: string;
  redancer: boolean;
}

export interface HeatSheetRow {
  heat_number: number;
  role: DancerRole;
  slot: number;
  bib: string;
  name: string;
  redancer: boolean;
}

/** Groups the rows the database returns into heats, in heat and slot order. */
export function heatSheetFromRows(contest: string, stage: RoundStage, rows: HeatSheetRow[]): HeatSheet {
  const heats = new Map<number, HeatSheet["heats"][number]>();
  for (const row of [...rows].sort((a, b) => a.heat_number - b.heat_number || a.slot - b.slot)) {
    const heat = heats.get(row.heat_number) ?? { number: row.heat_number, leaders: [], followers: [] };
    heats.set(row.heat_number, heat);
    (row.role === "leader" ? heat.leaders : heat.followers).push({ bib: row.bib, name: row.name, redancer: row.redancer });
  }
  return { contest, stage, heats: [...heats.values()].sort((a, b) => a.number - b.number) };
}

const dancerLine = (d: HeatSheetDancer) => `${d.bib}${d.name ? ` ${d.name}` : ""}${d.redancer ? " (redance)" : ""}`;

/** Plain text for a group chat: one heat after another, a dancer per line. */
export function heatSheetText(sheet: HeatSheet): string {
  const parts = [`${sheet.contest} · ${STAGE_LABELS[sheet.stage]} heats`];
  for (const heat of sheet.heats) {
    parts.push(
      [`*Heat ${heat.number}*`, "Leaders:", ...heat.leaders.map(dancerLine), "Followers:", ...heat.followers.map(dancerLine)].join("\n")
    );
  }
  if (sheet.heats.some((heat) => [...heat.leaders, ...heat.followers].some((d) => d.redancer))) {
    parts.push("(redance) = dancing again to fill the floor, not judged.");
  }
  return parts.join("\n\n");
}
