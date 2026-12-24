import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { aggregateProvidersByCategory, parseProvider } from "../scripts/data.ts";
import { readCatalog } from "../scripts/sync/catalog.ts";
import { applyDiscovery, readDiscovery, reconcile, refreshDiscovery } from "../scripts/sync/discovery.ts";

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
    assert.equal(result.agreedCount, common.length + 1);
    const feeds = { global: result, cn: catalog([]) };
    const first = reconcile(undefined, feeds, [], today);
    assert.ok(first.global.entries.includes("+.unpublished.org"));
    assert.ok(first.global.entries.includes("exact.org"));
    assert.ok(first.global.entries.includes("api.example.com"));
    assert.deepEqual(first.global.pendingSince, { "+.mirror.org": today });
    assert.deepEqual(reconcile(first, feeds, [], today), first);
    const confirmed = reconcile(first, feeds, [], "2026-12-22");
    assert.ok(confirmed.global.entries.includes("+.mirror.org"));
    assert.ok(!confirmed.global.entries.includes("+.exact.org"));
    assert.ok(!confirmed.global.entries.includes("+.tracker.net"));
    assert.equal(confirmed.global.pendingSince, undefined);
    const original = reconcile(undefined, catalogs(["+.unpublished.org", "+.mirror.org", "+.tracker.net"]), [], today);
    const absent = reconcile(original, catalogs([]), [], today);
    const next = reconcile(absent, { global: result, cn: catalog([]) }, [], "2026-12-22");
    assert.ok(next.global.entries.includes("+.unpublished.org"));
    assert.ok(next.global.entries.includes("+.mirror.org"));
    assert.deepEqual(next.global.missingSince, {});
    // A new tag must not silently withdraw a previously routed domain.
    assert.ok(next.global.entries.includes("+.tracker.net"));
  });

  it("requires consecutive eligible observations in the same region only for mirror additions", () => {
    const rule = "api.service.org";
    const mirror = { global: catalog([], [rule]), cn: catalog([]) };
    const first = reconcile(undefined, mirror, [], today);
    assert.deepEqual(first.global.entries, []);
    const absent = reconcile(first, catalogs([]), [], today);
    assert.deepEqual(reconcile(absent, mirror, [], "2026-12-22").global.entries, []);
    const conflict = reconcile(first, { ...mirror, cn: catalog(["+.service.org"]) }, [], "2026-12-22");
    assert.equal(conflict.global.pendingSince, undefined);
    assert.deepEqual(conflict.global.entries, []);
    assert.deepEqual(conflict.cn.entries, []);
    const moved = reconcile(first, { cn: mirror.global, global: mirror.cn }, [], "2026-12-22");
    assert.deepEqual(moved.cn.pendingSince, { [rule]: "2026-12-22" });
    const excluded = reconcile(first, mirror, ["service.org"], "2026-12-22");
    assert.equal(excluded.global.pendingSince, undefined);
    assert.deepEqual(excluded.global.entries, []);
    assert.deepEqual(reconcile(first, catalogs([rule]), [], today).global.entries, [rule]);
  });

  it("rejects truncated feeds and includes outside the configured catalog", async (t) => {
    await assert.rejects(readCatalog("cn", async () => "example.org"), /Incomplete/);
    const get = t.mock.fn(async () => "include:https://example.org/elsewhere");
    await assert.rejects(readCatalog("cn", get), /Invalid or excessive/);
    assert.equal(get.mock.callCount(), 2);
  });

  it("excludes shared roots, curated domains, malformed rules and cross-region collisions", () => {
    const next = reconcile(undefined, catalogs([
      "+.google.com", "+.co.uk", "+.github.io", "+.lovable.app", "+.example.org", "api.curated.com",
      "+.shared.ai", "192.0.2.1", "*.wild.com", "bad/path.com",
      "api.valid.ai", "+.valid.ai", "api.example.net"
    ], ["api.shared.ai", "+.service.cn"]), ["cdn.example.org", "curated.com"], today);
    assert.deepEqual(next.global.entries, ["+.valid.ai", "api.example.net"]);
    assert.deepEqual(next.cn.entries, ["+.service.cn"]);
  });

  it("keeps the original scope when regions overlap and transfers only after confirmed withdrawal", () => {
    const original = reconcile(undefined, catalogs(["+.example.org"], ["api.service.cn"]), [], today);
    const conflict = catalogs(["+.example.org", "+.service.cn"], ["+.example.org", "app.example.org", "api.service.cn"]);
    const kept = reconcile(original, conflict, [], today);
    assert.deepEqual(kept.global.entries, ["+.example.org"]);
    assert.deepEqual(kept.cn.entries, ["api.service.cn"]);
    const moved = catalogs([], ["+.example.org", "api.service.cn"]);
    const pending = reconcile(kept, moved, [], today);
    assert.deepEqual(pending.global.entries, ["+.example.org"]);
    assert.deepEqual(pending.cn.entries, ["api.service.cn"]);
    const transferred = reconcile(pending, moved, [], "2026-12-22");
    assert.deepEqual(transferred.global.entries, []);
    assert.deepEqual(transferred.cn.entries, ["+.example.org", "api.service.cn"]);
  });

  it("requires absence on two distinct successful UTC dates and resets on recovery", () => {
    const live = catalogs(["+.example.com"]);
    const original = reconcile(undefined, live, [], today);
    const first = reconcile(original, catalogs([]), [], today);
    assert.deepEqual(first.global.entries, ["+.example.com"]);
    assert.deepEqual(reconcile(first, catalogs([]), [], today), first);
    assert.deepEqual(reconcile(first, live, [], "2026-12-22"), original);
    assert.deepEqual(reconcile(first, catalogs([]), [], "2026-12-22").global.entries, []);
    assert.deepEqual(reconcile(original, live, ["example.com"], today).global.entries, []);
  });

  it("annotates failed fetches and mass deletions in Actions without advancing the snapshot", async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ai-discovery-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const summary = path.join(dir, "summary.md");
    t.mock.property(process, "env", { ...process.env, GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: summary });
    t.mock.timers.enable({ apis: ["Date"], now: new Date(today) });
    const log = t.mock.method(console, "log", () => {});
    const live = { global: catalog(["+.example.org"], ["api.other.org"]), cn: catalog(["+.service.cn"]) };
    await refreshDiscovery(dir, [], async (scope) => live[scope]);
    const saved = await readDiscovery(dir);
    assert.equal(saved?.global.pendingSince?.["api.other.org"], today);
    t.mock.timers.setTime(Date.parse("2026-12-22"));
    await refreshDiscovery(dir, [], async () => { throw new Error("offline"); });
    assert.deepEqual(await readDiscovery(dir), saved);
    await refreshDiscovery(dir, [], async () => catalog([]));
    assert.deepEqual(await readDiscovery(dir), saved);
    const warnings = log.mock.calls.filter((call) => call.arguments[0].startsWith("::warning::"));
    assert.equal(warnings.length, 2);
    const report = await readFile(summary, "utf8");
    assert.ok(report.includes("Keeping previous snapshot: Error: offline"));
    assert.ok(report.includes("global catalog size changed by more than 30%"));
    await refreshDiscovery(dir, [], async (scope) => live[scope]);
    assert.ok((await readDiscovery(dir))?.global.entries.includes("api.other.org"));
  });

  it("guards regional losses even if the catalog size is stable and new rules mask the loss", async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ai-discovery-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const warn = t.mock.method(console, "warn", () => {});
    t.mock.property(process, "env", { ...process.env, GITHUB_ACTIONS: "false" });
    t.mock.timers.enable({ apis: ["Date"], now: new Date(today) });
    const domains = Array.from({ length: 10 }, (_, i) => `+.service${i}.cn`);
    const global = Array.from({ length: 50 }, (_, i) => `+.other${i}.org`);
    const live = catalogs(global, domains);
    const replacement = catalogs(global, [...domains.slice(5), "+.one.cn", "+.two.cn", "+.three.cn", "+.four.cn", "+.five.cn"]);
    await refreshDiscovery(dir, [], async (scope) => live[scope]);
    await refreshDiscovery(dir, [], async (scope) => replacement[scope]);
    const first = await readDiscovery(dir);
    t.mock.timers.setTime(Date.parse("2026-12-22"));
    await refreshDiscovery(dir, [], async (scope) => replacement[scope]);
    assert.deepEqual(await readDiscovery(dir), first);
    assert.match(warn.mock.calls[0]!.arguments[0], /cn discovery would lose/);
    await refreshDiscovery(dir, ["service0.cn", "service1.cn"], async (scope) => replacement[scope]);
    assert.deepEqual((await readDiscovery(dir))?.cn.entries, [...replacement.cn.community].sort());
    assert.equal(warn.mock.callCount(), 1);
  });

  it("retains environment-like names and assigns Coze's Chinese domains only to the CN provider", () => {
    const cn = parseProvider("provider: local\nname: Local\nscope: cn\naliases: [coze-cn]\nrules: {domainSuffix: [coze.cn]}", "local.yaml");
    const global = parseProvider("provider: coze\nname: Coze\nrules: {domainSuffix: [coze.com]}", "coze.yaml");
    const hosts = ["cozetest.cn", "cozetest2.cn", "cozetest3.cn"];
    const live = catalogs(["+.copilot-stg.com", "+.latest.org"], [...hosts.map((d) => "+." + d), "+.doubao-dev.com"]);
    const snapshot = reconcile(undefined, live, [], today);
    const extra = applyDiscovery([global, cn], snapshot);
    assert.deepEqual(cn.rules.domainSuffix, ["coze.cn", ...hosts]);
    assert.deepEqual(global.rules.domainSuffix, ["coze.com"]);
    assert.deepEqual(extra.find((p) => p.scope === "global")?.rules.domainSuffix, ["copilot-stg.com", "latest.org"]);
    assert.deepEqual(extra.find((p) => p.scope === "cn")?.rules.domainSuffix, ["doubao-dev.com"]);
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
    assert.ok(doubao.rules.domain.includes("img.doubaocdn2.com"));
    assert.ok(!doubao.rules.domainSuffix.includes("doubaocdn2.com"));
    assert.ok(coze.rules.domainSuffix.includes("coze-dns-01.com"));
    assert.ok(coze.rules.domainSuffix.includes("coze-dns-02.com"));
    assert.ok(miaoda.rules.domainSuffix.includes("appmiaoda.com"));
    const targets = aggregateProvidersByCategory(providers, "cn");
    const suffixes = (id: string) => targets.find((t) => t.id === id)!.rules.domainSuffix;
    for (const id of ["cn-model", "cn-media"]) {
      assert.ok(suffixes(id).includes("doubaoapps.com"));
      assert.ok(suffixes(id).includes("doubaocdn.com"));
      assert.ok(!suffixes(id).includes("coze-dns-02.com"));
    }
    assert.ok(suffixes("cn-coding").includes("coze-dns-02.com"));
    assert.ok(suffixes("cn-coding").includes("appmiaoda.com"));
    assert.ok(!suffixes("cn-coding").includes("doubaocdn.com"));
    assert.deepEqual(extra.find((p) => p.scope === "cn")?.rules.domainSuffix, ["coze-dns-01.net", "doubaocdnother.com"]);
    assert.deepEqual(extra.find((p) => p.scope === "global")?.rules.domainSuffix, ["coze-dns-99.com"]);
  });

  it("only assigns confirmed aliases in the right scope and keeps other discoveries regional", () => {
    const provider = parseProvider("provider: demo\nname: Demo\naliases: [agent]\nrules: { domainSuffix: [agent.org] }", "demo.yaml");
    const snapshot = reconcile(undefined, catalogs(["+.agent.ai", "app.example.org"], ["+.agent.cn"]), [], today);
    const extra = applyDiscovery([provider], snapshot);
    assert.deepEqual(provider.rules.domainSuffix, ["agent.ai", "agent.org"]);
    assert.deepEqual(extra.find((p) => p.scope === "global")?.rules.domain, ["app.example.org"]);
    assert.deepEqual(extra.find((p) => p.scope === "cn")?.rules.domainSuffix, ["agent.cn"]);
  });
});
