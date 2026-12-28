"use client";

import { useState } from "react";
import { STAGE_LABELS } from "@/core/round-rules";
import { heatSheetText, type HeatSheet, type HeatSheetDancer } from "@/lib/heat-sheet";

function Dancer({ dancer }: { dancer: HeatSheetDancer }) {
  return (
    <li className={`flex items-baseline gap-2 py-0.5 ${dancer.redancer ? "text-amber-800" : ""}`}>
      <span className={`w-10 shrink-0 text-right font-mono text-base font-bold ${dancer.redancer ? "" : "text-gray-900"}`}>{dancer.bib}</span>
      <span className="min-w-0 flex-1 break-words">
        {dancer.name}
        {dancer.redancer ? <span className="ml-1 rounded bg-amber-100 px-1 text-xs font-semibold">redance</span> : null}
      </span>
    </li>
  );
}

/** The heat list as competitors see it: heats with bibs and names. Used by the public link and the organiser's preview. */
export function HeatSheetView({ sheet }: { sheet: HeatSheet }) {
  const [copied, setCopied] = useState(false);
  const hasRedancers = sheet.heats.some((heat) => [...heat.leaders, ...heat.followers].some((d) => d.redancer));

  async function copyText() {
    try {
      await navigator.clipboard.writeText(heatSheetText(sheet));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-gray-600">{sheet.contest}</p>
          <h1 className="text-2xl font-semibold">{STAGE_LABELS[sheet.stage]} heats</h1>
        </div>
        <button type="button" onClick={() => void copyText()} className="rounded border border-gray-300 px-3 py-1.5 text-sm print:hidden">
          {copied ? "Copied" : "Copy as text"}
        </button>
      </header>
      {sheet.heats.length === 0 ? <p className="text-sm text-gray-600">Heats are not ready yet.</p> : null}
      {sheet.heats.map((heat) => (
        <section key={heat.number} className="break-inside-avoid rounded-lg border border-gray-300 p-3" aria-label={`Heat ${heat.number}`}>
          <h2 className="text-lg font-bold">Heat {heat.number}</h2>
          <div className="mt-1 grid grid-cols-2 gap-x-4 text-sm">
            {([
              ["Leaders", heat.leaders],
              ["Followers", heat.followers]
            ] as const).map(([title, dancers]) => (
              <div key={title} className="min-w-0">
                <h3 className="border-b border-gray-200 pb-0.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
                <ul aria-label={`Heat ${heat.number} ${title.toLowerCase()}`}>
                  {dancers.map((dancer) => (
                    <Dancer key={`${dancer.bib}-${dancer.redancer}`} dancer={dancer} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
      {hasRedancers ? <p className="text-xs text-gray-600">Redance: dancing again to fill the floor. Not judged in that heat.</p> : null}
    </div>
  );
}
