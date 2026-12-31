// Runs the astronomy scans off the main thread for astroTasks.ts.

import { runTask, type TaskRequest, type TaskResponse } from "./astro/tasks";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<TaskRequest>) => void) | null;
  postMessage: (message: TaskResponse | { ready: true }) => void;
};

ctx.onmessage = ({ data: { id, name, args } }) => {
  try {
    ctx.postMessage({ id, ok: true, result: runTask(name, args) });
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    ctx.postMessage({ id, ok: false, error: { name: error.name, message: error.message } });
  }
};

// tells the page the script loaded, so a later crash is not mistaken for a
// failure to start
ctx.postMessage({ ready: true });
