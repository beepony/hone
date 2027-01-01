export interface LatestThrottle {
  schedule: (task: () => void) => void;
  flush: () => void;
  cancel: () => void;
}

/**
 * Runs the first task immediately, then at most one task per interval, always the
 * most recent. Skipped tasks are never evaluated, so callers can defer expensive
 * work (parsing, unmasking, IPC) into the task itself.
 */
export function createLatestThrottle(intervalMs: number): LatestThrottle {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: (() => void) | null = null;

  const runPending = () => {
    timer = null;
    if (!pending) return;
    const task = pending;
    pending = null;
    timer = setTimeout(runPending, intervalMs);
    task();
  };

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  return {
    schedule(task) {
      pending = task;
      if (timer === null) runPending();
    },
    flush() {
      clear();
      const task = pending;
      pending = null;
      task?.();
    },
    cancel() {
      clear();
      pending = null;
    },
  };
}
