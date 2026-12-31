"use client";

// State of the reading for ONE subject. Everything held here is tagged with
// the subject it belongs to, so a change of subject can never show an old
// reading under a new heading, and it cancels the call in flight.

import { useCallback, useEffect, useState } from "react";
import type { AiCallError, AiCallResult } from "@/lib/aiClient";
import { loadReading, saveReading } from "@/lib/readings";
import { useStream, type StreamIo } from "./useStream";

export interface Reading {
  answer: string;
  provider: string;
  createdAt: number;
  /** known only for a reading made in this visit */
  costUsd?: number;
}

export type ReadingStatus = "idle" | "streaming" | "done" | "error";

interface State {
  tag: string;
  /** the saved-reading lookup has finished */
  loaded: boolean;
  running: boolean;
  /** last complete reading */
  saved: Reading | null;
  /** an answer that was stopped or cut short */
  partial: string | null;
  error: AiCallError | null;
  /** how the last call of this visit ended, for screen readers */
  ended: "complete" | "partial" | null;
}

const blank = (tag: string): State => ({
  tag,
  loaded: false,
  running: false,
  saved: null,
  partial: null,
  error: null,
  ended: null,
});

export function useAiReading(subject: string, version: string, profileIds: number[]) {
  const tag = `${subject}|${version}`;
  const [state, setState] = useState<State>(() => blank(tag));
  const { text, busy, start, stop: stopStream } = useStream();
  const cur = state.tag === tag ? state : blank(tag);

  /** Apply a change only if the subject is still the same */
  const patch = useCallback(
    (p: Partial<State>) => setState((s) => (s.tag === tag ? { ...s, ...p } : s)),
    [tag]
  );

  useEffect(() => {
    let alive = true;
    setState(blank(tag));
    loadReading(subject, version)
      .catch(() => null)
      .then((r) => {
        if (alive) setState((s) => (s.tag === tag ? { ...s, loaded: true, saved: s.saved ?? r } : s));
      });
    return () => {
      alive = false;
      stopStream();
    };
  }, [tag, subject, version, stopStream]);

  const ids = profileIds.join(",");
  const run = useCallback(
    async (request: (io: StreamIo) => Promise<AiCallResult | AiCallError>) => {
      patch({ running: true, partial: null, error: null, ended: null });
      const out = await start(request);
      if (!out) return;
      const { result, partial } = out;
      if (typeof result === "string") {
        patch({ running: false, error: result, partial: partial || null });
      } else if (result.incomplete) {
        patch({ running: false, partial: result.answer, ended: "partial" });
      } else {
        const reading = {
          answer: result.answer,
          provider: result.provider,
          costUsd: result.costUsd,
          createdAt: Date.now(),
        };
        patch({ running: false, saved: reading, ended: "complete" });
        saveReading({
          key: subject,
          version,
          profileIds: ids.split(",").map(Number),
          answer: reading.answer,
          provider: reading.provider,
          createdAt: reading.createdAt,
        }).catch(() => {
          // the reading is on screen; saving it is best-effort
        });
      }
    },
    [patch, start, subject, version, ids]
  );

  const stop = useCallback(() => {
    const partial = stopStream();
    patch({ running: false, partial: partial || null, ended: partial ? "partial" : null });
  }, [patch, stopStream]);

  const streaming = cur.running && busy;
  const status: ReadingStatus = streaming
    ? "streaming"
    : cur.error
      ? "error"
      : cur.saved || cur.partial
        ? "done"
        : "idle";

  return {
    status,
    loaded: cur.loaded,
    text: streaming ? text : (cur.partial ?? cur.saved?.answer ?? ""),
    /** details of the complete reading on screen, if that is what is shown */
    reading: !streaming && cur.partial === null ? cur.saved : null,
    incomplete: !streaming && cur.partial !== null,
    error: cur.error,
    ended: cur.ended,
    run,
    stop,
  };
}
