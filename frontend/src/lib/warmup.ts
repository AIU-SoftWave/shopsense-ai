/**
 * Backend warm-up coordination.
 *
 * The production API runs on a free hosting tier that sleeps after inactivity
 * and needs ~30-60 s to cold start. Every API call awaits one shared warm-up
 * that polls a cheap health ping until the backend answers, so the first page
 * load after idle waits instead of failing, and the UI can show a banner.
 */

export type WarmupState = "idle" | "checking" | "waking" | "ready" | "failed";

export interface WarmupOptions {
  /** Resolves when the backend answered; rejects/throws when it did not. */
  ping: () => Promise<unknown>;
  /** Total time budget before giving up. */
  deadlineMs?: number;
  /** Delays between consecutive pings; the last value repeats. */
  backoffMs?: readonly number[];
  /**
   * Report "waking" if the first ping is still pending after this long. A
   * sleeping host usually holds the connection open rather than failing fast,
   * so waiting for the first ping to fail would hide the banner for its whole
   * timeout.
   */
  slowAfterMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface Warmup {
  ensureAwake: () => Promise<void>;
  getState: () => WarmupState;
  subscribe: (listener: () => void) => () => void;
}

export const DEFAULT_WARMUP_DEADLINE_MS = 120_000;
export const DEFAULT_WARMUP_SLOW_AFTER_MS = 2_000;
const DEFAULT_BACKOFF_MS = [1_000, 2_000, 3_000, 5_000] as const;

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export function createWarmup({
  ping,
  deadlineMs = DEFAULT_WARMUP_DEADLINE_MS,
  backoffMs = DEFAULT_BACKOFF_MS,
  slowAfterMs = DEFAULT_WARMUP_SLOW_AFTER_MS,
  now = Date.now,
  sleep = defaultSleep,
}: WarmupOptions): Warmup {
  let state: WarmupState = "idle";
  let inFlight: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  const setState = (next: WarmupState) => {
    if (state === next) {
      return;
    }
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };

  // Pings are intentionally sequential: each retry waits for the previous one.
  const attemptFrom = async (attempt: number, deadline: number): Promise<void> => {
    try {
      await ping();
      setState("ready");
      return;
    } catch {
      if (now() >= deadline) {
        setState("failed");
        return;
      }
    }
    setState("waking");
    const delay = backoffMs[Math.min(attempt, backoffMs.length - 1)] ?? 0;
    await sleep(Math.min(delay, Math.max(0, deadline - now())));
    return attemptFrom(attempt + 1, deadline);
  };

  const run = () => {
    setState("checking");
    const slowTimer = setTimeout(() => {
      if (state === "checking") {
        setState("waking");
      }
    }, slowAfterMs);
    return attemptFrom(0, now() + deadlineMs).finally(() => clearTimeout(slowTimer));
  };

  const ensureAwake = () => {
    if (state === "ready") {
      return Promise.resolve();
    }
    // A failed warm-up is retried on the next call instead of being cached.
    inFlight ??= run().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return { ensureAwake, getState: () => state, subscribe };
}
