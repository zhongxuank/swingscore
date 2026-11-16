"use client";

import { useState } from "react";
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
      className={`h-8 rounded px-2.5 text-sm ${pressed ? "bg-gray-900 font-semibold text-white" : "border border-gray-300 bg-white"} ${className}`}
    >
      {children}
    </button>
  );
}

export function NamesToggle({ names, onChange }: { names: boolean; onChange: (value: boolean) => void }) {
  return (
    <Seg pressed={names} onClick={() => onChange(!names)} label="Names">
      Names {names ? "on" : "off"}
    </Seg>
  );
}

const MODES: Array<{ mode: ListMode; text: string; label: string }> = [
  { mode: "all", text: "All", label: "All dancers" },
  { mode: "ranked", text: "Ranked", label: "Ranked by score" },
  { mode: "todo", text: "To do", label: "To do" },
  { mode: "conflicts", text: "Conflicts", label: "Conflicts" }
];

/** The fixed bottom bar of list modes. */
export function ListModeBar({ mode, onChange }: { mode: ListMode; onChange: (mode: ListMode) => void }) {
  return (
    <nav aria-label="List mode" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-gray-300 bg-white">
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

export function SubmitButton({ short, label, confirmLabel, confirming, disabled, onClick }: { confirmLabel?: string; short: string; label: string; confirming: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={confirming ? confirmLabel ?? `Tap again to submit ${label}` : `Submit ${label}`}
      disabled={disabled}
      onClick={onClick}
      className="h-8 rounded bg-green-700 px-3 text-sm font-semibold text-white disabled:opacity-40"
    >
      {confirming ? "Tap again" : `Done ${short}✓`}
    </button>
  );
}
