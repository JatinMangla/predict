"use client";

// One cancellable streaming AI call. Chunks are buffered and painted at most
// once per animation frame.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiCallError, AiCallResult } from "@/lib/aiClient";

export interface StreamIo {
  signal: AbortSignal;
  onDelta: (text: string) => void;
}

export function useStream() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const frame = useRef(0);
  const buffer = useRef("");

  const cancelFrame = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };

  /** Cancel the call and return whatever had arrived */
  const stop = useCallback((): string => {
    ctl.current?.abort();
    ctl.current = null;
    cancelFrame();
    setBusy(false);
    return buffer.current;
  }, []);

  useEffect(() => () => void stop(), [stop]);

  /** Resolves to null when the call was stopped or superseded */
  const start = useCallback(
    async (run: (io: StreamIo) => Promise<AiCallResult | AiCallError>) => {
      stop();
      const c = new AbortController();
      ctl.current = c;
      buffer.current = "";
      setText("");
      setBusy(true);
      let result: AiCallResult | AiCallError;
      try {
        result = await run({
          signal: c.signal,
          onDelta: (d) => {
            if (c.signal.aborted) return;
            buffer.current += d;
            frame.current ||= requestAnimationFrame(() => {
              frame.current = 0;
              setText(buffer.current);
            });
          },
        });
      } catch {
        result = "failed";
      }
      if (c.signal.aborted || result === "aborted") return null;
      ctl.current = null;
      cancelFrame();
      setBusy(false);
      return { result, partial: buffer.current };
    },
    [stop]
  );

  return { text, busy, start, stop };
}
