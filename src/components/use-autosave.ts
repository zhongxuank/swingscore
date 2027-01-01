"use client";

import { useEffect, useRef, useState } from "react";

export type SaveState = "saved" | "dirty" | "saving" | "error";

const RETRY_MS = 5000;

/**
 * Saves `value` a moment after it stops changing, and keeps retrying every few seconds if saving fails (for
 * example when the internet drops), so nothing typed is lost. Values are compared as JSON.
 */
export function useAutosave<T>(value: T, save: (value: T) => Promise<void>, delay = 700): SaveState {
  const [state, setState] = useState<SaveState>("saved");
  const key = JSON.stringify(value);
  const saved = useRef(key);
  const latest = useRef(value);
  const saveRef = useRef(save);
  useEffect(() => {
    latest.current = value;
    saveRef.current = save;
  });

  useEffect(() => {
    if (key === saved.current) {
      setState("saved");
      return;
    }
    setState("dirty");
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = async () => {
      if (stopped) return;
      setState("saving");
      const sending = latest.current;
      try {
        await saveRef.current(sending);
        // Remember what the server holds now, even if the value changed meanwhile, so a change back still saves.
        saved.current = JSON.stringify(sending);
        if (stopped) return;
        setState(saved.current === JSON.stringify(latest.current) ? "saved" : "dirty");
      } catch {
        if (stopped) return;
        setState("error");
        timer = setTimeout(() => void attempt(), RETRY_MS);
      }
    };
    timer = setTimeout(() => void attempt(), delay);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, delay]);

  return state;
}
