"use client";

import { useEffect, useState } from "react";
import type { ListMode } from "@/lib/judge-sheet";

const NAMES_KEY = "swingscore-show-names";

/** The Names toggle, remembered per device. On by default; no storage just means it resets. */
export function useShowNames(): [boolean, (value: boolean) => void] {
  const [names, setNames] = useState(() => {
    try {
      return window.localStorage.getItem(NAMES_KEY) !== "off";
    } catch {
      return true;
    }
  });
  return [
    names,
    (value) => {
      setNames(value);
      try {
        window.localStorage.setItem(NAMES_KEY, value ? "on" : "off");
      } catch {
        // Not remembered.
      }
    }
  ];
}

export function Seg({ pressed, onClick, children, label, className = "" }: { pressed: boolean; onClick: () => void; children: React.ReactNode; label?: string; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={`h-8 shrink-0 whitespace-nowrap rounded px-2.5 text-sm ${pressed ? "bg-gray-900 font-semibold text-white" : "border border-gray-300 bg-white"} ${className}`}
    >
      {children}
    </button>
  );
}

export function NamesToggle({ names, onChange, short = false }: { names: boolean; onChange: (value: boolean) => void; short?: boolean }) {
  return (
    <Seg pressed={names} onClick={() => onChange(!names)} label="Names">
      {short ? "Names" : `Names ${names ? "on" : "off"}`}
    </Seg>
  );
}

const MODES: Array<{ mode: ListMode; text: string; label: string }> = [
  { mode: "all", text: "All", label: "All dancers" },
  { mode: "ranked", text: "Ranked", label: "Ranked by score" },
  { mode: "todo", text: "To do", label: "To do" },
  { mode: "conflicts", text: "Conflicts", label: "Conflicts" }
];

/** The list modes as a small inline group, for the compact landscape header. */
export function ListModeSegs({ mode, onChange }: { mode: ListMode; onChange: (mode: ListMode) => void }) {
  return (
    <nav aria-label="List mode" className="flex shrink-0 gap-1">
      {MODES.map((m) => (
        <Seg key={m.mode} pressed={mode === m.mode} onClick={() => onChange(m.mode)} label={m.label} className="h-7 px-2 text-xs">
          {m.text}
        </Seg>
      ))}
    </nav>
  );
}

/** The fixed bottom bar of list modes. It slides away with the header while scrolling down. */
export function ListModeBar({ mode, onChange, hidden = false }: { mode: ListMode; onChange: (mode: ListMode) => void; hidden?: boolean }) {
  return (
    <nav
      aria-label="List mode"
      className={`fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-gray-300 bg-white pb-[env(safe-area-inset-bottom)] transition-transform duration-200 ${hidden ? "translate-y-full" : ""}`}
    >
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          aria-pressed={mode === m.mode}
          aria-label={m.label}
          onClick={() => onChange(m.mode)}
          className={`h-12 text-sm ${mode === m.mode ? "bg-gray-900 font-semibold text-white" : "text-gray-700"}`}
        >
          {m.text}
        </button>
      ))}
    </nav>
  );
}

export type ChiefTab = "score" | "results" | "review";
const CHIEF_TAB_TEXT: Record<ChiefTab, [string, string]> = { score: ["Sheet", "My sheet"], results: ["Cut", "Counts and cut"], review: ["Results", "Results review"] };

/** The chief judge's switch between their own sheet and the counts and cut. Sits in each screen's header. */
export function ChiefTabs({ tab, onChange, tabs = ["score", "results"] }: { tab: ChiefTab; onChange: (tab: ChiefTab) => void; tabs?: ChiefTab[] }) {
  return (
    <div className="flex shrink-0 gap-1" role="tablist" aria-label="Chief judge">
      {tabs.map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          aria-label={CHIEF_TAB_TEXT[value][1]}
          onClick={() => onChange(value)}
          className={`h-8 shrink-0 whitespace-nowrap rounded px-2.5 text-sm font-medium ${tab === value ? "bg-blue-700 text-white" : "border border-gray-300 bg-white"}`}
        >
          {CHIEF_TAB_TEXT[value][0]}
        </button>
      ))}
    </div>
  );
}

/**
 * A short, wide screen: a phone on its side, where Safari's own bars already take a lot of the height.
 * The sheets then fold their header into two thin rows.
 */
export function useCompact(): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const update = () => setCompact(window.innerHeight < 500 && window.innerWidth > window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return compact;
}

/** True while the page is scrolling down past the top, so headers can slide away the way Safari's bars do. */
export function useHideOnScroll(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setHidden(false);
      else if (y > last + 6) setHidden(true);
      else if (y < last - 6) setHidden(false);
      else return;
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return hidden;
}

export function SubmitButton({ short, label, confirmLabel, confirming, disabled, onClick }: { confirmLabel?: string; short: string; label: string; confirming: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={confirming ? confirmLabel ?? `Tap again to submit ${label}` : `Submit ${label}`}
      disabled={disabled}
      onClick={onClick}
      className="h-8 shrink-0 whitespace-nowrap rounded bg-green-700 px-3 text-sm font-semibold text-white disabled:opacity-40"
    >
      {confirming ? "Tap again" : `Done ${short}✓`}
    </button>
  );
}

/** The sheet's title line: whose sheet it is first and bold, so it survives truncation on a narrow phone. */
export function SheetTitle({ name, isChief, detail, className = "" }: { name?: string; isChief?: boolean; detail: string; className?: string }) {
  return (
    <p className={`min-w-0 flex-1 truncate text-sm ${className}`} data-testid="sheet-title">
      <span className="font-semibold text-gray-900">
        {isChief ? "Chief judge " : ""}
        {name ?? "Judge"}
      </span>
      {detail ? <span className="text-gray-500"> · {detail}</span> : null}
    </p>
  );
}

/** The judge's name on its own, for the compact landscape header. */
export function SheetName({ name, isChief }: { name?: string; isChief?: boolean }) {
  return (
    <span className="max-w-[12rem] shrink-0 truncate text-xs font-semibold text-gray-900" data-testid="sheet-title">
      {isChief ? "CJ " : ""}
      {name ?? "Judge"}
    </span>
  );
}
