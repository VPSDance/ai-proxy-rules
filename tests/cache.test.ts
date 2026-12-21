import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FetchCache } from "../scripts/sync/cache.js";

describe("FetchCache", () => {
  let cacheDir: string;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(async () => {
    cacheDir = await mkdtemp(path.join(os.tmpdir(), "ai-proxy-cache-"));
    originalFetch = globalThis.fetch;
  });

  afterEach(async () => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    await rm(cacheDir, { recursive: true, force: true });
  });

  it("caches successful fetches and returns the body", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("hello world", { status: 200 })
    ) as typeof globalThis.fetch;

    const cache = new FetchCache(cacheDir);
    const text = await cache.fetch("https://example.com/a");

    expect(text).toBe("hello world");
    expect(cache.getWarnings()).toEqual([]);

    const indexRaw = await readFile(path.join(cacheDir, "_index.json"), "utf8");
    expect(indexRaw).toContain("https://example.com/a");
  });

  it("falls back to cache and emits a warning when fetch fails", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("fresh", { status: 200 })
    ) as typeof globalThis.fetch;
    const cache1 = new FetchCache(cacheDir);
    await cache1.fetch("https://example.com/b");

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("network unreachable")) as typeof globalThis.fetch;
    const cache2 = new FetchCache(cacheDir);
    const text = await cache2.fetch("https://example.com/b");

    expect(text).toBe("fresh");
    const warnings = cache2.getWarnings();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.url).toBe("https://example.com/b");
    expect(warnings[0]?.reason).toContain("network unreachable");
  });

  it("throws when both fetch fails and no cache exists", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as typeof globalThis.fetch;
    const cache = new FetchCache(cacheDir);
    await expect(cache.fetch("https://example.com/c")).rejects.toThrow(/no cache available/);
  });

  it("refreshes unchanged content but keeps the last successful time on fallback", async () => {
    const key = "https://example.com/d";
    const offline = async () => { throw new Error("offline"); };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2025-01-01T00:00:00Z"));
    await new FetchCache(cacheDir).cached(key, async () => "same text");
    vi.setSystemTime(new Date("2025-02-01T00:00:00Z"));
    await new FetchCache(cacheDir).cached(key, async () => "same text");

    vi.setSystemTime(new Date("2025-02-02T00:00:00Z"));
    const recent = new FetchCache(cacheDir);
    expect(await recent.cached(key, offline)).toBe("same text");
    expect(recent.getStaleWarnings()).toEqual([]);
    expect(recent.getWarnings()[0]?.cachedAt).toBe("2025-02-01T00:00:00.000Z");

    vi.setSystemTime(new Date("2025-03-13T00:00:00Z"));
    const stale = new FetchCache(cacheDir);
    await stale.cached(key, offline);
    expect(stale.getStaleWarnings()).toEqual([{ url: key, ageDays: 40 }]);
    expect(await new FetchCache(cacheDir).lastFetched(key)).toBe("2025-02-01T00:00:00.000Z");
  });

  it("does not infer a successful fetch from a legacy cache file's modification time", async () => {
    const key = "https://example.com/legacy";
    await new FetchCache(cacheDir).cached(key, async () => "legacy");
    await rm(path.join(cacheDir, "_fetched.json"));
    const cache = new FetchCache(cacheDir);
    expect(await cache.cached(key, async () => { throw new Error("offline"); })).toBe("legacy");
    expect(cache.getWarnings()[0]?.cachedAt).toBeUndefined();
    expect(await cache.lastFetched(key)).toBeUndefined();
  });

  it("prunes orphan cache entries not used in this run", async () => {
    globalThis.fetch = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(new Response(`body-of-${url}`, { status: 200 }))
    ) as typeof globalThis.fetch;
    const cache1 = new FetchCache(cacheDir);
    await Promise.all([cache1.fetch("https://example.com/keep"), cache1.fetch("https://example.com/drop")]);
    const snapshot = new FetchCache(cacheDir);
    expect(await snapshot.lastFetched("https://example.com/keep")).toBeDefined();
    expect(await snapshot.lastFetched("https://example.com/drop")).toBeDefined();

    // Second run only uses one URL
    const cache2 = new FetchCache(cacheDir);
    await cache2.fetch("https://example.com/keep");
    const removed = await cache2.pruneOrphans();

    expect(removed.some((entry) => entry.includes("drop"))).toBe(true);

    const indexRaw = await readFile(path.join(cacheDir, "_index.json"), "utf8");
    expect(indexRaw).toContain("/keep");
    expect(indexRaw).not.toContain("/drop");
    const pruned = new FetchCache(cacheDir);
    expect(await pruned.lastFetched("https://example.com/keep")).toBeDefined();
    expect(await pruned.lastFetched("https://example.com/drop")).toBeUndefined();
  });

  it("removes stray files in cache dir during prune", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("kept", { status: 200 })
    ) as typeof globalThis.fetch;
    const cache = new FetchCache(cacheDir);
    await cache.fetch("https://example.com/k");

    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, "stray.txt"), "leftover", "utf8");

    const removed = await cache.pruneOrphans();
    expect(removed).toContain("stray.txt");
  });
});
