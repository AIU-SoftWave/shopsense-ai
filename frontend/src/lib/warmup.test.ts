import { describe, expect, it, vi } from "vitest";

import { createWarmup } from "./warmup";

function fakeClock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

describe("createWarmup", () => {
  it("resolves immediately when the backend is already awake", async () => {
    const ping = vi.fn().mockResolvedValue({ status: "ok" });
    const warmup = createWarmup({ ping, ...fakeClock() });

    await warmup.ensureAwake();
    await warmup.ensureAwake();

    expect(ping).toHaveBeenCalledTimes(1);
    expect(warmup.getState()).toBe("ready");
  });

  it("keeps pinging while the backend cold starts and reports the waking state", async () => {
    const ping = vi
      .fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValue({ status: "ok" });
    const warmup = createWarmup({ ping, ...fakeClock() });
    const states: string[] = [];
    warmup.subscribe(() => states.push(warmup.getState()));

    await warmup.ensureAwake();

    expect(ping).toHaveBeenCalledTimes(3);
    expect(states).toEqual(["checking", "waking", "ready"]);
  });

  it("shares one warm-up between concurrent callers", async () => {
    const ping = vi.fn().mockRejectedValueOnce(new Error("asleep")).mockResolvedValue({});
    const warmup = createWarmup({ ping, ...fakeClock() });

    await Promise.all([warmup.ensureAwake(), warmup.ensureAwake(), warmup.ensureAwake()]);

    expect(ping).toHaveBeenCalledTimes(2);
  });

  it("gives up after the deadline and retries on the next call", async () => {
    const ping = vi.fn().mockRejectedValue(new Error("down"));
    const warmup = createWarmup({ ping, deadlineMs: 10_000, backoffMs: [4_000], ...fakeClock() });

    await warmup.ensureAwake();
    expect(warmup.getState()).toBe("failed");
    const attempts = ping.mock.calls.length;

    ping.mockResolvedValue({});
    await warmup.ensureAwake();
    expect(ping.mock.calls).toHaveLength(attempts + 1);
    expect(warmup.getState()).toBe("ready");
  });
});
