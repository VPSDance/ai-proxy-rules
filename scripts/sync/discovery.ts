import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "tldts";
import { z } from "zod";
import { dangerousDomainSuffixes } from "../checks/conflicts.js";
import { emptyRuleSet, isDomainCoveredBySuffix, mergeRuleSets } from "../rules.js";
import { providerScopes, type ProviderScope, type ProviderSource, type RuleSet } from "../types.js";
import { readCatalog, type Catalog } from "./catalog.js";
import { reportSyncIssue } from "./report.js";

export const discoveryFile = "_discovery.json";
const region = z.object({
  catalogSize: z.number().int().nonnegative(),
  entries: z.array(z.string()),
  missingSince: z.record(z.string(), z.iso.date()),
  pendingSince: z.record(z.string(), z.iso.date()).optional()
});
const schema = z.object({ global: region, cn: region });
export type Discovery = z.infer<typeof schema>;
type Catalogs = Record<ProviderScope, Catalog>;

export async function readDiscovery(dir: string): Promise<Discovery | undefined> {
  try {
    return schema.parse(JSON.parse(await readFile(path.join(dir, discoveryFile), "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

// Marketplaces, general corporate sites and shared infrastructure are not AI-only.
const shared = new Set([
  ...dangerousDomainSuffixes, "envato.com", "envato-static.com", "envatousercontent.com", "themeforest.net",
  "sensetime.com", "aispeech.com", "liveperson.net", "lpsnmedia.net", "googleapis.com", "githubusercontent.com",
  "qq.com", "tencent.com", "baidu.com", "aliyun.com", "cloudfront.net", "azureedge.net", "sentry.io", "datadoghq.com"
]);

function host(entry: string): string {
  return entry.replace(/^\+\./, "");
}

export function eligible(entry: string, existing: string[]): boolean {
  const value = host(entry);
  if (!/^[a-z0-9.-]+$/.test(value) || value.length > 253) return false;
  // Environment-like names can be legitimate service endpoints. Respect the
  // catalog's explicit tags rather than guessing from strings such as "test".
  const info = parse(value, { allowPrivateDomains: true, validateHostname: true });
  if (info.hostname !== value || !info.domain || !info.isIcann || info.isPrivate) return false;
  if (entry.startsWith("+.") && (shared.has(value) || value !== info.domain)) return false;
  // Do not widen curated hosts into parent suffixes, or move them across regions.
  return !existing.some((known) => isDomainCoveredBySuffix(value, known) || isDomainCoveredBySuffix(known, value));
}

export function reconcile(previous: Discovery | undefined, catalogs: Catalogs, existing: string[], today: string): Discovery {
  // Establish prior ownership before admitting new rules. Pending removals
  // keep their region during the grace period, even if the other region adds them.
  function retain(scope: ProviderScope) {
    const old = previous?.[scope];
    const active = new Set<string>();
    const missingSince: Record<string, string> = {};
    for (const rule of old?.entries ?? []) {
      if (!eligible(rule, existing)) continue;
      if (!catalogs[scope].seen.has(rule)) {
        const since = old?.missingSince[rule];
        if (since && since < today) continue;
        missingSince[rule] = today;
      }
      active.add(rule);
    }
    return { active, missingSince };
  }
  const retained = { global: retain("global"), cn: retain("cn") };

  function update(scope: ProviderScope) {
    const other = scope === "cn" ? "global" : "cn";
    const blocked = [...existing, ...[...catalogs[other].seen, ...retained[other].active].map(host)];
    const { active, missingSince } = retained[scope];
    const { community, excluded, seen, agreedCount } = catalogs[scope];
    for (const rule of community) {
      if (eligible(rule, blocked)) active.add(rule);
    }
    // The compiled list loses tags. Never infer a wider suffix from an
    // exact v2fly host, or reintroduce a tagged exclusion via the mirror.
    const mirrorBlocked = [...blocked, ...Array.from(community, host), ...Array.from(excluded, host)];
    const pendingSince: Record<string, string> = {};
    for (const rule of seen) {
      if (active.has(rule) || community.has(rule) || excluded.has(rule)) continue;
      if (!eligible(rule, mirrorBlocked)) continue;
      const since = previous?.[scope].pendingSince?.[rule];
      if (since && since < today) active.add(rule);
      else pendingSince[rule] = today;
    }
    const suffixes = [...active].filter((entry) => entry.startsWith("+.")).map(host);
    const entries = [...active].filter((rule) =>
      rule.startsWith("+.") || !suffixes.some((suffix) => isDomainCoveredBySuffix(rule, suffix))
    );
    for (const rule of Object.keys(missingSince)) {
      if (!entries.includes(rule)) delete missingSince[rule];
    }
    return {
      catalogSize: agreedCount, entries: entries.sort(), missingSince,
      ...(Object.keys(pendingSince).length ? { pendingSince } : {})
    };
  }
  return { global: update("global"), cn: update("cn") };
}

export async function refreshDiscovery(
  dir: string, existing: string[], load = readCatalog
): Promise<void> {
  const previous = await readDiscovery(dir);
  // A curated replacement or explicit exclusion must also win on fallback.
  if (previous) {
    for (const scope of providerScopes) {
      const saved = previous[scope];
      saved.entries = saved.entries.filter((entry) => eligible(entry, existing));
      for (const entry of Object.keys(saved.missingSince)) {
        if (!saved.entries.includes(entry)) delete saved.missingSince[entry];
      }
      if (saved.pendingSince) {
        for (const entry of Object.keys(saved.pendingSince)) {
          if (!eligible(entry, existing)) delete saved.pendingSince[entry];
        }
        if (!Object.keys(saved.pendingSince).length) delete saved.pendingSince;
      }
    }
  }

  let next: Discovery;
  try {
    const [global, cn] = await Promise.all([load("global"), load("cn")]);
    next = reconcile(previous, { global, cn }, existing, new Date().toISOString().slice(0, 10));
    for (const scope of providerScopes) {
      const before = previous?.[scope];
      if (!before) continue;
      const after = next[scope];
      const size = before.catalogSize;
      if (size && Math.abs(after.catalogSize - size) > size * 0.3) {
        throw new Error(`${scope} catalog size changed by more than 30% (${size} → ${after.catalogSize})`);
      }
      // Unrelated additions must not hide a large loss of previously covered domains.
      const suffixes = after.entries.filter((rule) => rule.startsWith("+.")).map(host);
      const lost = before.entries.filter((rule) => !after.entries.includes(rule) &&
        !suffixes.some((suffix) => isDomainCoveredBySuffix(host(rule), suffix)));
      if (lost.length > before.entries.length * 0.3) {
        throw new Error(`${scope} discovery would lose ${lost.length}/${before.entries.length} rules (>30%): ${lost.slice(0, 5).join(", ")}`);
      }
    }
  } catch (error) {
    if (!previous) throw error;
    reportSyncIssue(`[discovery] Keeping previous snapshot: ${error}`);
    next = previous;
  }
  await writeFile(path.join(dir, discoveryFile), JSON.stringify(next, null, 2) + "\n", "utf8");
  console.log(`[discovery] global: ${next.global.entries.length}, cn: ${next.cn.entries.length}`);
}

function discoveryLabel(scope: ProviderScope, value: string): string | undefined {
  const { domain, domainWithoutSuffix } = parse(value);
  if (!domain || !domainWithoutSuffix) return;
  if (scope === "cn") {
    // v2fly data/doubao mixes Coze and Doubao. Match only their known families.
    if (/^cozetest\d*\.cn$/.test(domain) || /^coze-dns-\d+\.com$/.test(domain)) return "coze";
    if (/^doubao(?:apps|cdn)\d*\.com$/.test(domain)) return "doubao";
    // v2fly category-ai-cn lists the app host alongside miaoda.cn.
    if (domain === "appmiaoda.com") return "miaoda";
  }
  return domainWithoutSuffix.replace(/-(dev|stg|staging|test)\d*$/, "");
}

// Require both a provider name or alias and a matching curated suffix.
function owns(provider: ProviderSource, label: string): boolean {
  const matches = provider.provider === label || provider.aliases?.includes(label) ||
    (provider.scope === "cn" && provider.aliases?.includes(label + "-cn"));
  if (!matches) return false;
  return provider.rules.domainSuffix.some((suffix) => parse(suffix).domainWithoutSuffix === label);
}

export function applyDiscovery(providers: ProviderSource[], snapshot: Discovery): ProviderSource[] {
  const existing = providers.flatMap(({ rules }) => [...rules.domain, ...rules.domainSuffix]);
  const supplements: ProviderSource[] = [];
  for (const scope of providerScopes) {
    const extra = emptyRuleSet();
    const assigned = new Map<ProviderSource, RuleSet>();
    for (const entry of snapshot[scope].entries) {
      if (!eligible(entry, existing)) continue;
      const value = host(entry);
      const label = discoveryLabel(scope, value);
      const owner = label && providers.find((p) => (p.scope ?? "global") === scope && owns(p, label));
      const rules = owner ? assigned.get(owner) ?? emptyRuleSet() : extra;
      rules[entry.startsWith("+.") ? "domainSuffix" : "domain"].push(value);
      if (owner) assigned.set(owner, rules);
    }
    for (const [owner, rules] of assigned) {
      owner.groups.push({ name: "Discovered", rules });
      owner.rules = mergeRuleSets([owner.rules, rules]);
    }
    if (extra.domain.length || extra.domainSuffix.length) {
      supplements.push({
        provider: scope + "-discovered", name: "Discovered (" + scope + ")", scope,
        groups: [{ name: "AI services", rules: extra }], rules: extra
      });
    }
  }
  return supplements;
}
