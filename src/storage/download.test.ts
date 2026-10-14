import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadText } from "./backup";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
function downloadEnvironment(failure?: "append" | "click") {
  vi.useFakeTimers();
  const link = {
    href: "",
    download: "",
    click: vi.fn(() => {
      if (failure === "click") throw new Error("Download blocked");
    }),
    remove: vi.fn(),
  };
  const append = vi.fn(() => {
    if (failure === "append") throw new Error("Document unavailable");
  });
  vi.stubGlobal("document", { createElement: () => link, body: { append } });
  vi.stubGlobal("window", { setTimeout });
  const create = vi
    .spyOn(URL, "createObjectURL")
    .mockReturnValue("blob:core-test");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  return { link, append, create, revoke };
}
describe("local backup download cleanup", () => {
  it("removes the temporary link and retains a started object URL long enough for the browser", async () => {
    const { link, revoke } = downloadEnvironment();
    downloadText('{"backup":true}', "core.json");
    expect(link.download).toBe("core.json");
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.remove).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(revoke).toHaveBeenCalledWith("blob:core-test");
  });
  it.each(["append", "click"] as const)(
    "cleans up and reports a failure during %s",
    (failure) => {
      const { link, revoke } = downloadEnvironment(failure);
      expect(() =>
        downloadText("original data", "core-original.json"),
      ).toThrow();
      expect(link.remove).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith("blob:core-test");
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
