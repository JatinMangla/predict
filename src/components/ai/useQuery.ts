"use client";

// Page choices kept in the URL, so Back and reload restore them.
// Callers must sit under a Suspense boundary and validate what they read.

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

export function useQuery() {
  const params = useSearchParams();
  const setQuery = useCallback((updates: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null) url.searchParams.delete(k);
      else url.searchParams.set(k, v);
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);
  return [params, setQuery] as const;
}
