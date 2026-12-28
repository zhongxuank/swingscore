"use client";

import { createClient } from "@supabase/supabase-js";
import { createContext, useContext, useMemo } from "react";
import type { AccessStore } from "@/data/access";
import { createSupabaseAccess } from "@/data/supabase-access";
import { supabaseConfig } from "@/lib/supabase/config";

/** Lets the public demo hand the link screens a pretend store instead of the database. */
export const AccessStoreContext = createContext<AccessStore | null>(null);

/** The store a private link uses. It never signs in or keeps a session: the token is the only credential. */
export function useAccessStore(): AccessStore {
  const provided = useContext(AccessStoreContext);
  return useMemo(() => {
    if (provided) return provided;
    const { url, anonKey } = supabaseConfig();
    return createSupabaseAccess(createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } }));
  }, [provided]);
}
