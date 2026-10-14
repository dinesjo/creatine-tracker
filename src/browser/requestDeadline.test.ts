import { afterEach, describe, expect, it, vi } from "vitest";
import { withDeadline } from "./requestDeadline";
afterEach(() => vi.useRealTimers());
describe("browser request deadlines", () => {
  it("returns successful work and removes the timeout", async () => {
    vi.useFakeTimers();
    await expect(
      withDeadline(Promise.resolve("ready"), 15000, "stalled"),
    ).resolves.toBe("ready");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("reports a stalled request without waiting forever", async () => {
    vi.useFakeTimers();
    const result = withDeadline(new Promise(() => {}), 15000, "stalled");
    const assertion = expect(result).rejects.toThrow("stalled");
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("forwards an early failure and removes its timeout", async () => {
    vi.useFakeTimers();
    await expect(
      withDeadline(
        Promise.reject(new Error("network failed")),
        15000,
        "stalled",
      ),
    ).rejects.toThrow("network failed");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not run another operation or change the result when late work resolves", async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const operation = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const result = withDeadline(operation, 15000, "stalled");
    const assertion = expect(result).rejects.toThrow("stalled");
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
    finish("late success");
    await operation;
    await expect(result).rejects.toThrow("stalled");
  });
});
