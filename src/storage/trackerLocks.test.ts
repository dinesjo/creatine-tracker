import { afterEach, describe, expect, it, vi } from "vitest";
import { withTrackerLock } from "./trackerTransactions";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("cross-tab write coordination", () => {
  it("uses an exclusive lock and returns the transaction result", async () => {
    const request = vi.fn(
      async (_name: string, _options: unknown, callback: () => unknown) =>
        callback(),
    );
    vi.stubGlobal("navigator", { locks: { request } });
    expect(await withTrackerLock(() => 7)).toBe(7);
    expect(request.mock.calls[0][0]).toBe("creatine-core-journal");
    expect(request.mock.calls[0][1]).toMatchObject({ mode: "exclusive" });
  });
  it("continues once when a browser denies lock access, but does not replay a failed transaction", async () => {
    const work = vi.fn(() => 5);
    vi.stubGlobal("navigator", {
      locks: {
        request: async () => {
          throw new DOMException("Unavailable", "SecurityError");
        },
      },
    });
    expect(await withTrackerLock(work)).toBe(5);
    expect(work).toHaveBeenCalledTimes(1);
    const failed = vi.fn(() => {
      throw new DOMException("Failed work", "SecurityError");
    });
    vi.stubGlobal("navigator", {
      locks: {
        request: async (
          _name: string,
          _options: unknown,
          callback: () => unknown,
        ) => callback(),
      },
    });
    await expect(withTrackerLock(failed)).rejects.toThrow("Failed work");
    expect(failed).toHaveBeenCalledTimes(1);
  });
  it("ends a stalled lock request without running the change", async () => {
    vi.useFakeTimers();
    const work = vi.fn();
    vi.stubGlobal("navigator", {
      locks: {
        request: (_name: string, options: { signal: AbortSignal }) =>
          new Promise((_, reject) =>
            options.signal.addEventListener(
              "abort",
              () => reject(new DOMException("Stopped", "AbortError")),
              { once: true },
            ),
          ),
      },
    });
    const request = withTrackerLock(work);
    const check = expect(request).rejects.toThrow(
      "Another tab is still saving",
    );
    await vi.advanceTimersByTimeAsync(3000);
    await check;
    expect(work).not.toHaveBeenCalled();
  });
});
