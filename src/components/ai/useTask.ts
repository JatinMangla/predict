"use client";

// Result of an async computation. A result that arrives after its inputs have
// changed is dropped, and is never shown for the new inputs.

import { useCallback, useEffect, useState } from "react";

/** `task` must be memoised: a new function means new inputs. null = not ready */
export function useTask<T>(task: (() => Promise<T>) | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    task: (() => Promise<T>) | null;
    data: T | null;
    error: string | null;
  }>({ task: null, data: null, error: null });

  useEffect(() => {
    if (!task) return;
    let stale = false;
    setState({ task: null, data: null, error: null });
    task().then(
      (data) => {
        if (!stale) setState({ task, data, error: null });
      },
      (e: unknown) => {
        if (!stale) setState({ task, data: null, error: e instanceof Error ? e.message : String(e) });
      }
    );
    return () => {
      stale = true;
    };
  }, [task, attempt]);

  const fresh = task !== null && state.task === task;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : null,
    loading: !fresh,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
