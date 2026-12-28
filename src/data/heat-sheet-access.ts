import type { SupabaseClient } from "@supabase/supabase-js";
import type { RoundStage } from "@/core/round-rules";
import { heatSheetFromRows, type HeatSheet, type HeatSheetRow } from "@/lib/heat-sheet";

/** Loads a public heat list by its token. Null when the token is wrong or replaced. Works signed out. */
export async function loadHeatSheet(client: SupabaseClient, token: string): Promise<HeatSheet | null> {
  const { data, error } = await client.rpc("load_heat_sheet", { token });
  if (error) throw new Error(`Database error (${error.code}): ${error.message}`);
  if (!data) return null;
  const raw = data as { contest: string; stage: RoundStage; heats: HeatSheetRow[] };
  return heatSheetFromRows(raw.contest, raw.stage, raw.heats);
}

/** The address a heat list link opens. */
export const heatSheetPath = (token: string) => `/h/${token}`;
