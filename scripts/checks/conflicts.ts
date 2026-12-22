import { isDomainCoveredBySuffix } from "../rules.js";
import type { ProviderSource } from "../types.js";

export const dangerousDomainSuffixes = new Set([
  "adobe.com",
  "amazon.com",
  "amazonaws.com",
  "apple.com",
  "azure.com",
  "canva.com",
  "cloudflare.com",
  "facebook.com",
  "github.com",
  "google.com",
  "icloud.com",
  "live.com",
  "meta.com",
  "microsoft.com",
  "office.com",
  "vercel.app",
  "windows.net",
  "youtube.com"
]);

// SkywalkerJi lists the overseas Trae API under v2fly's broader China suffix.
// Only these two suffixes in this direction can share a regional boundary.
function isTraeFallback(parent: ProviderSource, suffix: string, child: ProviderSource, host: string): boolean {
  return parent.provider === "bytedance-ai-cn" && parent.scope === "cn" && suffix === "mchost.guru" &&
    child.provider === "bytedance-ai" && child.scope === "global" && host === "trae-api-sg.mchost.guru";
}

export function findDomainConflicts(providers: ProviderSource[]) {
  const domainConflicts: string[] = [];
  const sharedMatches = new Map<string, Set<string>>();
  for (const owner of providers) {
    const { domain, domainSuffix, domainKeyword } = owner.rules;
    for (const other of providers) {
      if (owner === other) continue;
      const regional = (owner.scope ?? "global") !== (other.scope ?? "global");
      const report = (rule: string, host: string) => {
        const match = `${owner.provider} ${rule} also matches ${other.provider}`;
        if (regional) {
          domainConflicts.push(`cross-region: ${match} ${host}`);
          return;
        }
        // Same-region overlap can be intentional. Keep the fallback and report it once.
        const hosts = sharedMatches.get(match) ?? new Set<string>();
        hosts.add(host);
        sharedMatches.set(match, hosts);
      };
      // Identical same-region rules can represent a shared endpoint (e.g. Cloudflare).
      // Compare identical cross-region entries only once, even without a Git baseline.
      const checkEqual = regional && owner.provider < other.provider;
      if (checkEqual) {
        for (const host of other.rules.domain) {
          if (domain.includes(host)) report("DOMAIN," + host, host);
        }
        for (const keyword of other.rules.domainKeyword) {
          if (domainKeyword.some((k) => k.toLowerCase() === keyword.toLowerCase())) report("DOMAIN-KEYWORD," + keyword, keyword);
        }
      }
      for (const host of [...other.rules.domain, ...other.rules.domainSuffix]) {
        for (const suffix of domainSuffix) {
          if (!isDomainCoveredBySuffix(host, suffix)) continue;
          if (host === suffix && other.rules.domainSuffix.includes(host) && !checkEqual) continue;
          if (other.rules.domainSuffix.includes(host) && isTraeFallback(owner, suffix, other, host)) continue;
          report("DOMAIN-SUFFIX," + suffix, host);
        }
        for (const keyword of domainKeyword) {
          if (host.includes(keyword.toLowerCase())) report("DOMAIN-KEYWORD," + keyword, host);
        }
      }
    }
  }
  const domainOverlaps = Array.from(sharedMatches, ([match, hosts]) => `${match}: ${[...hosts].join(", ")}`);
  return { domainConflicts, domainOverlaps };
}
