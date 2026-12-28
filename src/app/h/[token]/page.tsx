import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { HeatSheetView } from "@/components/heat-sheet-view";
import { loadHeatSheet } from "@/data/heat-sheet-access";
import { supabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Heats · Swingscore", robots: { index: false, follow: false } };

/** The public heat list. Signed out, read only: heats, bibs and names, nothing a judge or emcee link can see. */
export default async function HeatSheetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { url, anonKey } = supabaseConfig();
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const sheet = await loadHeatSheet(client, token);

  if (!sheet) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold">This heat list isn&apos;t available</h1>
        <p className="mt-2 text-sm text-gray-600">The link may have been replaced. Ask the organiser for the latest one.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-3xl p-4">
      <HeatSheetView sheet={sheet} />
    </main>
  );
}
