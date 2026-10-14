import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
const template = readFileSync("scripts/worker-maintenance.js", "utf8");
const scope = "https://core.test/";
const cacheName = (id, origin = scope) =>
  `core-${id.repeat(16)}-precache-v2-${origin}`;
const recordUrl = (name) =>
  new URL(`.core-cache-releases/${encodeURIComponent(name)}`, scope).href;
const key = (request) => (typeof request === "string" ? request : request.url);
class Cache {
  entries = new Map();
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  async match(request) {
    return this.entries.get(key(request))?.clone();
  }
  async put(request, response) {
    this.entries.set(key(request), response.clone());
  }
  async delete(request) {
    return this.entries.delete(key(request));
  }
}
class Storage {
  entries;
  deleted = [];
  constructor(names) {
    this.entries = new Map(names.map((name) => [name, new Cache()]));
  }
  async keys() {
    return [...this.entries.keys()];
  }
  async open(name) {
    if (!this.entries.has(name)) this.entries.set(name, new Cache());
    return this.entries.get(name);
  }
  async delete(name) {
    this.deleted.push(name);
    return this.entries.delete(name);
  }
}
async function activate(storage, id) {
  let handler, work;
  runInNewContext(
    template.replace("__CORE_CACHE_ID__", `core-${id.repeat(16)}`),
    {
      self: {
        registration: { scope },
        addEventListener: (name, callback) => {
          if (name === "activate") handler = callback;
        },
      },
      caches: storage,
      URL,
      Response,
      Set,
      Promise,
    },
  );
  handler({
    waitUntil: (promise) => {
      work = promise;
    },
  });
  await work;
}
async function record(storage, names) {
  const cache = await storage.open(`core-releases-${scope}`);
  for (const name of names)
    await cache.put(recordUrl(name), new Response(name));
}
describe("release cache cleanup", () => {
  it("keeps three releases during migration and never deletes another app's caches", async () => {
    const foreign = cacheName("9", "https://core.test/other/");
    const storage = new Storage([
      "another-app-cache",
      foreign,
      `workbox-precache-v2-${scope}`,
      cacheName("1"),
      cacheName("2"),
      cacheName("3"),
    ]);
    await activate(storage, "3");
    expect(storage.deleted).toEqual([`workbox-precache-v2-${scope}`]);
    expect(await storage.keys()).toContain("another-app-cache");
    expect(await storage.keys()).toContain(foreign);
    for (const id of ["1", "2", "3"])
      expect(await storage.keys()).toContain(cacheName(id));
  });
  it("retains activated releases and leaves a newer installing cache alone", async () => {
    const storage = new Storage([
      cacheName("1"),
      cacheName("2"),
      cacheName("a"),
      cacheName("3"),
      cacheName("f"),
    ]);
    await record(storage, [cacheName("1"), cacheName("2")]);
    await activate(storage, "3");
    expect(storage.deleted).toEqual([cacheName("a")]);
    expect(await storage.keys()).toContain(cacheName("f"));
    for (const id of ["1", "2", "3"])
      expect(await storage.keys()).toContain(cacheName(id));
  });
  it("prunes the oldest activated release after the next successful activation", async () => {
    const storage = new Storage([
      cacheName("1"),
      cacheName("2"),
      cacheName("3"),
      cacheName("4"),
    ]);
    await record(storage, [cacheName("1"), cacheName("2"), cacheName("3")]);
    await activate(storage, "4");
    expect(storage.deleted).toEqual([cacheName("1")]);
    expect(await storage.keys()).toContain(cacheName("4"));
  });
  it("does not delete anything when this worker has no installed cache", async () => {
    const storage = new Storage([cacheName("1"), cacheName("2")]);
    await activate(storage, "3");
    expect(storage.deleted).toEqual([]);
  });
  it("allows activation to finish if cache storage cannot be read", async () => {
    await expect(
      activate(
        {
          keys: async () => {
            throw new Error("Storage unavailable");
          },
        },
        "3",
      ),
    ).resolves.toBeUndefined();
  });
});
