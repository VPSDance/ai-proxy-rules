import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { aggregateProvidersByCategory, parseProvider } from "../scripts/data.js";
import { readCatalog } from "../scripts/sync/catalog.js";
import { applyDiscovery, readDiscovery, reconcile, refreshDiscovery } from "../scripts/sync/discovery.js";

const today = "2026-12-21";
const catalog = (entries: string[], mirrorOnly: string[] = []) => ({
  community: new Set(entries), excluded: new Set<string>(),
  seen: new Set([...entries, ...mirrorOnly]), agreedCount: entries.length
});
const catalogs = (global: string[], cn: string[] = []) => ({ global: catalog(global), cn: catalog(cn) });

describe("AI catalog discovery", () => {
  it("accepts unpublished v2fly domains without letting the mirror undo tags or widen exact hosts", async () => {
    const common = Array.from({ length: 55 }, (_, i) => `example${i}.org`);
    const list = [...common.map((d) => "+." + d), "+.tracker.net", "api.example.com", "+.mirror.org", "+.exact.org", "+.ads.org"];
    const result = await readCatalog("global", async (url) => {
      if (url.endsWith(".list")) return list.join("\n");
      if (url.endsWith("/example")) return "full:api.example.com\ntracker.net @telemetry\nfull:pixel.ads.org @ads";
      return [...common, "include:example", "full:exact.org", "unpublished.org"].join("\n");
    });
    expect(result.agreedCount).toBe(common.length + 1);
    const feeds = { global: result, cn: catalog([]) };
    const first = reconcile(undefined, feeds, [], today);
    expect(first.global.entries).toEqual(expect.arrayContaining(["+.unpublished.org", "exact.org", "api.example.com"]));
    expect(first.global.pendingSince).toEqual({ "+.mirror.org": today });
    expect(reconcile(first, feeds, [], today)).toEqual(first);
    const confirmed = reconcile(first, feeds, [], "2026-12-22");
    expect(confirmed.global.entries).toContain("+.mirror.org");
    expect(confirmed.global.entries).not.toContain("+.exact.org");
    expect(confirmed.global.entries).not.toContain("+.tracker.net");
    expect(confirmed.global.pendingSince).toBeUndefined();
    const original = reconcile(undefined, catalogs(["+.unpublished.org", "+.mirror.org", "+.tracker.net"]), [], today);
    const absent = reconcile(original, catalogs([]), [], today);
    const next = reconcile(absent, { global: result, cn: catalog([]) }, [], "2026-12-22");
    expect(next.global.entries).toEqual(expect.arrayContaining(["+.unpublished.org", "+.mirror.org"]));
    expect(next.global.missingSince).toEqual({});
    // A new tag must not silently withdraw a previously routed domain.
    expect(next.global.entries).toContain("+.tracker.net");
  });

  it("requires consecutive eligible observations in the same region only for mirror additions", () => {
    const rule = "api.service.org";
    const mirror = { global: catalog([], [rule]), cn: catalog([]) };
    const first = reconcile(undefined, mirror, [], today);
    expect(first.global.entries).toEqual([]);
    const absent = reconcile(first, catalogs([]), [], today);
    expect(reconcile(absent, mirror, [], "2026-12-22").global.entries).toEqual([]);
    const conflict = reconcile(first, { ...mirror, cn: catalog(["+.service.org"]) }, [], "2026-12-22");
    expect(conflict.global.pendingSince).toBeUndefined();
    expect(conflict.global.entries).toEqual([]);
    expect(conflict.cn.entries).toEqual([]);
    const moved = reconcile(first, { cn: mirror.global, global: mirror.cn }, [], "2026-12-22");
    expect(moved.cn.pendingSince).toEqual({ [rule]: "2026-12-22" });
    const excluded = reconcile(first, mirror, ["service.org"], "2026-12-22");
    expect(excluded.global.pendingSince).toBeUndefined();
    expect(excluded.global.entries).toEqual([]);
    expect(reconcile(first, catalogs([rule]), [], today).global.entries).toEqual([rule]);
  });

  it("rejects truncated feeds and includes outside the configured catalog", async () => {
    await expect(readCatalog("cn", async () => "example.org")).rejects.toThrow(/Incomplete/);
    const get = vi.fn(async () => "include:https://example.org/elsewhere");
    await expect(readCatalog("cn", get)).rejects.toThrow(/Invalid or excessive/);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("excludes shared roots, curated domains, malformed rules and cross-region collisions", () => {
    const next = reconcile(undefined, catalogs([
      "+.google.com", "+.co.uk", "+.github.io", "+.lovable.app", "+.example.org", "api.curated.com",
      "+.shared.ai", "192.0.2.1", "*.wild.com", "bad/path.com",
      "api.valid.ai", "+.valid.ai", "api.example.net"
    ], ["api.shared.ai", "+.service.cn"]), ["cdn.example.org", "curated.com"], today);
    expect(next.global.entries).toEqual(["+.valid.ai", "api.example.net"]);
    expect(next.cn.entries).toEqual(["+.service.cn"]);
  });

  it("keeps the original scope when regions overlap and transfers only after confirmed withdrawal", () => {
    const original = reconcile(undefined, catalogs(["+.example.org"], ["api.service.cn"]), [], today);
    const conflict = catalogs(["+.example.org", "+.service.cn"], ["+.example.org", "app.example.org", "api.service.cn"]);
    const kept = reconcile(original, conflict, [], today);
    expect(kept.global.entries).toEqual(["+.example.org"]);
    expect(kept.cn.entries).toEqual(["api.service.cn"]);
    const moved = catalogs([], ["+.example.org", "api.service.cn"]);
    const pending = reconcile(kept, moved, [], today);
    expect(pending.global.entries).toEqual(["+.example.org"]);
    expect(pending.cn.entries).toEqual(["api.service.cn"]);
    const transferred = reconcile(pending, moved, [], "2026-12-22");
    expect(transferred.global.entries).toEqual([]);
    expect(transferred.cn.entries).toEqual(["+.example.org", "api.service.cn"]);
  });

  it("requires absence on two distinct successful UTC dates and resets on recovery", () => {
    const live = catalogs(["+.example.com"]);
    const original = reconcile(undefined, live, [], today);
    const first = reconcile(original, catalogs([]), [], today);
    expect(first.global.entries).toEqual(["+.example.com"]);
    expect(reconcile(first, catalogs([]), [], today)).toEqual(first);
    expect(reconcile(first, live, [], "2026-12-22")).toEqual(original);
    expect(reconcile(first, catalogs([]), [], "2026-12-22").global.entries).toEqual([]);
    expect(reconcile(original, live, ["example.com"], today).global.entries).toEqual([]);
  });

  it("annotates failed fetches and mass deletions in Actions without advancing the snapshot", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ai-discovery-"));
    const summary = path.join(dir, "summary.md");
    vi.stubEnv("GITHUB_ACTIONS", "true");
    vi.stubEnv("GITHUB_STEP_SUMMARY", summary);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(today));
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const live = { global: catalog(["+.example.org"], ["api.other.org"]), cn: catalog(["+.service.cn"]) };
      await refreshDiscovery(dir, [], async (scope) => live[scope]);
      const saved = await readDiscovery(dir);
      expect(saved?.global.pendingSince).toHaveProperty(["api.other.org"]);
      vi.setSystemTime(new Date("2026-12-22"));
      await refreshDiscovery(dir, [], async () => { throw new Error("offline"); });
      expect(await readDiscovery(dir)).toEqual(saved);
      await refreshDiscovery(dir, [], async () => catalog([]));
      expect(await readDiscovery(dir)).toEqual(saved);
      const warnings = log.mock.calls.filter(([line]) => line.startsWith("::warning::"));
      expect(warnings).toHaveLength(2);
      const report = await readFile(summary, "utf8");
      expect(report).toContain("Keeping previous snapshot: Error: offline");
      expect(report).toContain("global catalog size changed by more than 30%");
      await refreshDiscovery(dir, [], async (scope) => live[scope]);
      expect((await readDiscovery(dir))?.global.entries).toContain("api.other.org");
    } finally {
      log.mockRestore();
      vi.useRealTimers();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("guards regional losses even if the catalog size is stable and new rules mask the loss", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ai-discovery-"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("GITHUB_ACTIONS", "false");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const domains = Array.from({ length: 10 }, (_, i) => `+.service${i}.cn`);
      const global = Array.from({ length: 50 }, (_, i) => `+.other${i}.org`);
      const live = catalogs(global, domains);
      const replacement = catalogs(global, [...domains.slice(5), "+.one.cn", "+.two.cn", "+.three.cn", "+.four.cn", "+.five.cn"]);
      vi.setSystemTime(new Date(today));
      await refreshDiscovery(dir, [], async (scope) => live[scope]);
      await refreshDiscovery(dir, [], async (scope) => replacement[scope]);
      const first = await readDiscovery(dir);
      vi.setSystemTime(new Date("2026-12-22"));
      await refreshDiscovery(dir, [], async (scope) => replacement[scope]);
      expect(await readDiscovery(dir)).toEqual(first);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("cn discovery would lose"));
      await refreshDiscovery(dir, ["service0.cn", "service1.cn"], async (scope) => replacement[scope]);
      expect((await readDiscovery(dir))?.cn.entries).toEqual([...replacement.cn.community].sort());
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("retains environment-like names and assigns Coze's Chinese domains only to the CN provider", () => {
    const cn = parseProvider("provider: local\nname: Local\nscope: cn\naliases: [coze-cn]\nrules: {domainSuffix: [coze.cn]}", "local.yaml");
    const global = parseProvider("provider: coze\nname: Coze\nrules: {domainSuffix: [coze.com]}", "coze.yaml");
    const hosts = ["cozetest.cn", "cozetest2.cn", "cozetest3.cn"];
    const live = catalogs(["+.copilot-stg.com", "+.latest.org"], [...hosts.map((d) => "+." + d), "+.doubao-dev.com"]);
    const snapshot = reconcile(undefined, live, [], today);
    const extra = applyDiscovery([global, cn], snapshot);
    expect(cn.rules.domainSuffix).toEqual(["coze.cn", ...hosts]);
    expect(global.rules.domainSuffix).toEqual(["coze.com"]);
    expect(extra.find((p) => p.scope === "global")?.rules.domainSuffix).toEqual(["copilot-stg.com", "latest.org"]);
    expect(extra.find((p) => p.scope === "cn")?.rules.domainSuffix).toEqual(["doubao-dev.com"]);
  });

  it("separates Doubao, Coze and Miaoda endpoints without widening hosts or matching lookalikes", () => {
    const local = (config: string) => parseProvider("scope: cn\nname: Demo\n" + config, "demo.yaml");
    const doubao = local("provider: ark\naliases: [doubao]\ncategories: [model, media]\nrules: {domainSuffix: [doubao.com]}");
    const coze = local("provider: local\naliases: [coze-cn]\ncategories: [coding]\nrules: {domainSuffix: [coze.cn]}");
    const miaoda = local("provider: miaoda\ncategories: [coding]\nrules: {domainSuffix: [miaoda.cn]}");
    const global = parseProvider("provider: coze\nname: Coze\nrules: {domainSuffix: [coze.com]}", "global.yaml");
    const providers = [doubao, coze, miaoda, global];
    const snapshot = reconcile(undefined, catalogs(["+.coze-dns-99.com"], [
      "+.doubaoapps.com", "+.doubaocdn.com", "img.doubaocdn2.com", "+.coze-dns-01.com",
      "+.coze-dns-02.com", "+.appmiaoda.com", "+.doubaocdnother.com", "+.coze-dns-01.net"
    ]), [], today);
    const extra = applyDiscovery(providers, snapshot);
    expect(doubao.rules.domain).toContain("img.doubaocdn2.com");
    expect(doubao.rules.domainSuffix).not.toContain("doubaocdn2.com");
    expect(coze.rules.domainSuffix).toEqual(expect.arrayContaining(["coze-dns-01.com", "coze-dns-02.com"]));
    expect(miaoda.rules.domainSuffix).toContain("appmiaoda.com");
    const targets = aggregateProvidersByCategory(providers, "cn");
    const suffixes = (id: string) => targets.find((t) => t.id === id)!.rules.domainSuffix;
    for (const id of ["cn-model", "cn-media"]) {
      expect(suffixes(id)).toEqual(expect.arrayContaining(["doubaoapps.com", "doubaocdn.com"]));
      expect(suffixes(id)).not.toContain("coze-dns-02.com");
    }
    expect(suffixes("cn-coding")).toEqual(expect.arrayContaining(["coze-dns-02.com", "appmiaoda.com"]));
    expect(suffixes("cn-coding")).not.toContain("doubaocdn.com");
    expect(extra.find((p) => p.scope === "cn")?.rules.domainSuffix).toEqual(["coze-dns-01.net", "doubaocdnother.com"]);
    expect(extra.find((p) => p.scope === "global")?.rules.domainSuffix).toEqual(["coze-dns-99.com"]);
  });

  it("only assigns confirmed aliases in the right scope and keeps other discoveries regional", () => {
    const provider = parseProvider("provider: demo\nname: Demo\naliases: [agent]\nrules: { domainSuffix: [agent.org] }", "demo.yaml");
    const snapshot = reconcile(undefined, catalogs(["+.agent.ai", "app.example.org"], ["+.agent.cn"]), [], today);
    const extra = applyDiscovery([provider], snapshot);
    expect(provider.rules.domainSuffix).toEqual(["agent.ai", "agent.org"]);
    expect(extra.find((p) => p.scope === "global")?.rules.domain).toEqual(["app.example.org"]);
    expect(extra.find((p) => p.scope === "cn")?.rules.domainSuffix).toEqual(["agent.cn"]);
  });
});
