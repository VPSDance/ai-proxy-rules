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

  it("recovers on the third attempt without reporting a fallback", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    globalThis.fetch = vi.fn()
      .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response("recovered"));
    const cache = new FetchCache(cacheDir);
    const result = cache.fetch("https://example.com/transient");
    await vi.advanceTimersByTimeAsync(999);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe("recovered");
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(cache.getWarnings()).toEqual([]);
  });

  it("respects a rate limit before retrying", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "5" } }))
      .mockResolvedValueOnce(new Response("fresh"));
    const result = new FetchCache(cacheDir).fetch("https://example.com/limited");
    await vi.advanceTimersByTimeAsync(4999);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe("fresh");
  });

  it.each([404, 429])("does not retry a permanent error or excessive server delay (%i)", async (status) => {
    const headers = new Headers();
    if (status === 429) headers.set("Retry-After", "120");
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status, headers }));
    await expect(new FetchCache(cacheDir).fetch("https://example.com/rejected")).rejects.toThrow(`HTTP ${status}`);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back once after exhausting retries", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("fresh", { status: 200 })
    ) as typeof globalThis.fetch;
    const cache1 = new FetchCache(cacheDir);
    await cache1.fetch("https://example.com/b");

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("network unreachable")) as typeof globalThis.fetch;
    const cache2 = new FetchCache(cacheDir);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const result = cache2.fetch("https://example.com/b");
    await vi.advanceTimersByTimeAsync(3000);
    const text = await result;
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);

    expect(text).toBe("fresh");
    const warnings = cache2.getWarnings();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.url).toBe("https://example.com/b");
    expect(warnings[0]?.reason).toContain("network unreachable");
    expect(warnings[0]?.reason).toContain("attempt 3/3");
  });

  it.each(["   ", "<!doctype html><html>Error</html>"])("retains valid rules on a bad HTTP 200 response: %s", async (body) => {
    const key = "https://example.com/rules";
    await new FetchCache(cacheDir).cached(key, async () => "example.org");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    globalThis.fetch = vi.fn().mockImplementation(async () => new Response(body));
    const cache = new FetchCache(cacheDir);
    const result = cache.fetch(key);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toBe("example.org");
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(cache.getWarnings()[0]?.reason).toContain("empty or HTML");
    await expect(new FetchCache(cacheDir).cached("uncached", async () => body)).rejects.toThrow(/no cache available/);
  });

  it("throws when both fetch fails and no cache exists", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as typeof globalThis.fetch;
    const cache = new FetchCache(cacheDir);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const result = expect(cache.fetch("https://example.com/c")).rejects.toThrow(/no cache available.*attempt 3\/3/);
    await vi.advanceTimersByTimeAsync(3000);
    await result;
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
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
