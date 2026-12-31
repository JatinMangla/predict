"use client";

// Loads a stored profile by id and computes its kundli client-side.

import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/db";
import { getKundli } from "@/lib/kundliCache";
import type { Kundli, StoredProfile } from "@/lib/astro/types";

export function useKundli(id: number | null): {
  profile: StoredProfile | null;
  kundli: Kundli | null;
  loading: boolean;
  /** null when fine or when the profile does not exist (profile is then null) */
  error: string | null;
} {
  const [profile, setProfile] = useState<StoredProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setProfile(null);
    setError(null);
    if (id === null || !Number.isInteger(id)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    db.profiles
      .get(id)
      .then((p) => {
        if (!cancelled) setProfile(p ?? null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const [kundli, kundliError] = useMemo((): [Kundli | null, string | null] => {
    if (!profile) return [null, null];
    try {
      return [getKundli(profile), null];
    } catch (e) {
      return [null, e instanceof Error ? e.message : String(e)];
    }
  }, [profile]);

  return { profile, kundli, loading, error: error ?? kundliError };
}
