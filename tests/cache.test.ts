import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { FetchCache } from "../scripts/sync/cache.ts";

// Each failed request schedules its retry asynchronously, after the response is read.
async function advance(t: TestContext, ...delays: number[]) {
  for (const delay of delays) {
    await setImmediate();
    t.mock.timers.tick(delay);
  }
}

describe("FetchCache", () => {
  let cacheDir: string;

  beforeEach(async () => {
    cacheDir = await mkdtemp(path.join(os.tmpdir(), "ai-proxy-cache-"));
  });

  afterEach(() => rm(cacheDir, { recursive: true, force: true }));

  it("caches successful fetches and returns the body", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response("hello world"));

    const cache = new FetchCache(cacheDir);
    const text = await cache.fetch("https://example.com/a");

    assert.equal(text, "hello world");
    assert.deepEqual(cache.getWarnings(), []);

    const indexRaw = await readFile(path.join(cacheDir, "_index.json"), "utf8");
    assert.ok(indexRaw.includes("https://example.com/a"));
  });

  it("recovers on the third attempt without reporting a fallback", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("recovered"));
    fetchMock.mock.mockImplementationOnce(async () => { throw new DOMException("timeout", "TimeoutError"); }, 0);
    fetchMock.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }), 1);
    const cache = new FetchCache(cacheDir);
    const result = cache.fetch("https://example.com/transient");
    await advance(t, 999);
    assert.equal(fetchMock.mock.callCount(), 1);
    await advance(t, 1, 1999);
    assert.equal(fetchMock.mock.callCount(), 2);
    await advance(t, 1);
    assert.equal(await result, "recovered");
    assert.equal(fetchMock.mock.callCount(), 3);
    assert.deepEqual(cache.getWarnings(), []);
  });

  it("respects a rate limit before retrying", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("fresh"));
    fetchMock.mock.mockImplementationOnce(async () =>
      new Response(null, { status: 429, headers: { "Retry-After": "5" } })
    );
    const result = new FetchCache(cacheDir).fetch("https://example.com/limited");
    await advance(t, 4999);
    assert.equal(fetchMock.mock.callCount(), 1);
    await advance(t, 1);
    assert.equal(await result, "fresh");
  });

  for (const status of [404, 429]) {
    it(`does not retry a permanent error or excessive server delay (${status})`, async (t) => {
      const headers = new Headers();
      if (status === 429) headers.set("Retry-After", "120");
      const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status, headers }));
      await assert.rejects(new FetchCache(cacheDir).fetch("https://example.com/rejected"), new RegExp(`HTTP ${status}`));
      assert.equal(fetchMock.mock.callCount(), 1);
    });
  }

  it("falls back once after exhausting retries", async (t) => {
    const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("network unreachable"); });
    fetchMock.mock.mockImplementationOnce(async () => new Response("fresh"));
    await new FetchCache(cacheDir).fetch("https://example.com/b");
    fetchMock.mock.resetCalls();
    const cache = new FetchCache(cacheDir);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const result = cache.fetch("https://example.com/b");
    await advance(t, 1000, 2000);
    const text = await result;
    assert.equal(fetchMock.mock.callCount(), 3);

    assert.equal(text, "fresh");
    const warnings = cache.getWarnings();
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0]?.url, "https://example.com/b");
    assert.ok(warnings[0]?.reason.includes("network unreachable"));
    assert.ok(warnings[0]?.reason.includes("attempt 3/3"));
  });

  for (const body of ["   ", "<!doctype html><html>Error</html>"]) {
    it(`retains valid rules on a bad HTTP 200 response: ${body}`, async (t) => {
      const key = "https://example.com/rules";
      await new FetchCache(cacheDir).cached(key, async () => "example.org");
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(body));
      const cache = new FetchCache(cacheDir);
      const result = cache.fetch(key);
      await advance(t, 1000, 2000);
      assert.equal(await result, "example.org");
      assert.equal(fetchMock.mock.callCount(), 3);
      assert.ok(cache.getWarnings()[0]?.reason.includes("empty or HTML"));
      await assert.rejects(new FetchCache(cacheDir).cached("uncached", async () => body), /no cache available/);
    });
  }

  it("throws when both fetch fails and no cache exists", async (t) => {
    const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
    const cache = new FetchCache(cacheDir);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const result = assert.rejects(cache.fetch("https://example.com/c"), /no cache available.*attempt 3\/3/);
    await advance(t, 1000, 2000);
    await result;
    assert.equal(fetchMock.mock.callCount(), 3);
  });

  it("refreshes unchanged content but keeps the last successful time on fallback", async (t) => {
    const key = "https://example.com/d";
    const offline = async () => { throw new Error("offline"); };
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2025-01-01T00:00:00Z") });
    await new FetchCache(cacheDir).cached(key, async () => "same text");
    t.mock.timers.setTime(Date.parse("2025-02-01T00:00:00Z"));
    await new FetchCache(cacheDir).cached(key, async () => "same text");

    t.mock.timers.setTime(Date.parse("2025-02-02T00:00:00Z"));
    const recent = new FetchCache(cacheDir);
    assert.equal(await recent.cached(key, offline), "same text");
    assert.deepEqual(recent.getStaleWarnings(), []);
    assert.equal(recent.getWarnings()[0]?.cachedAt, "2025-02-01T00:00:00.000Z");

    t.mock.timers.setTime(Date.parse("2025-03-13T00:00:00Z"));
    const stale = new FetchCache(cacheDir);
    await stale.cached(key, offline);
    assert.deepEqual(stale.getStaleWarnings(), [{ url: key, ageDays: 40 }]);
    assert.equal(await new FetchCache(cacheDir).lastFetched(key), "2025-02-01T00:00:00.000Z");
  });

  it("does not infer a successful fetch from a legacy cache file's modification time", async () => {
    const key = "https://example.com/legacy";
    await new FetchCache(cacheDir).cached(key, async () => "legacy");
    await rm(path.join(cacheDir, "_fetched.json"));
    const cache = new FetchCache(cacheDir);
    assert.equal(await cache.cached(key, async () => { throw new Error("offline"); }), "legacy");
    assert.equal(cache.getWarnings()[0]?.cachedAt, undefined);
    assert.equal(await cache.lastFetched(key), undefined);
  });

  it("prunes orphan cache entries not used in this run", async (t) => {
    t.mock.method(globalThis, "fetch", async (url: Parameters<typeof fetch>[0]) => new Response(`body-of-${url}`));
    const cache1 = new FetchCache(cacheDir);
    await Promise.all([cache1.fetch("https://example.com/keep"), cache1.fetch("https://example.com/drop")]);
    const snapshot = new FetchCache(cacheDir);
    assert.notEqual(await snapshot.lastFetched("https://example.com/keep"), undefined);
    assert.notEqual(await snapshot.lastFetched("https://example.com/drop"), undefined);

    // Second run only uses one URL
    const cache2 = new FetchCache(cacheDir);
    await cache2.fetch("https://example.com/keep");
    const removed = await cache2.pruneOrphans();

    assert.equal(removed.some((entry) => entry.includes("drop")), true);

    const indexRaw = await readFile(path.join(cacheDir, "_index.json"), "utf8");
    assert.ok(indexRaw.includes("/keep"));
    assert.ok(!indexRaw.includes("/drop"));
    const pruned = new FetchCache(cacheDir);
    assert.notEqual(await pruned.lastFetched("https://example.com/keep"), undefined);
    assert.equal(await pruned.lastFetched("https://example.com/drop"), undefined);
  });

  it("removes stray files in cache dir during prune", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response("kept"));
    const cache = new FetchCache(cacheDir);
    await cache.fetch("https://example.com/k");

    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, "stray.txt"), "leftover", "utf8");

    const removed = await cache.pruneOrphans();
    assert.ok(removed.includes("stray.txt"));
  });
});
