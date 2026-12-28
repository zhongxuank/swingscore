"use client";

import { useEffect, useMemo } from "react";
import type { ContestStore } from "@/data/store";
import { createSupabaseStore } from "@/data/supabase-store";
import { browserSupabase } from "@/lib/supabase/browser";

const CHANGED = "swingscore:changed";

/**
 * Wraps a store so every successful change (any call not named get… or list…) tells the page, so parts that
 * summarise the round, such as the next-step bar, can reload.
 */
export function notifyingStore(store: ContestStore): ContestStore {
  return new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== "function" || typeof key !== "string" || /^(get|list)/.test(key)) return value;
      return async (...args: unknown[]) => {
        const result = await value.apply(target, args);
        if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
        return result;
      };
    }
  });
}

/** The store screens use. Screens never talk to Supabase directly. */
export function useContestStore(): ContestStore {
  return useMemo(() => notifyingStore(createSupabaseStore(browserSupabase())), []);
}

/** Calls `onChange` after any change made through a screen's store on this page. */
export function useStoreChanges(onChange: () => void): void {
  useEffect(() => {
    window.addEventListener(CHANGED, onChange);
    return () => window.removeEventListener(CHANGED, onChange);
  }, [onChange]);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
