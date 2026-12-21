import { parseSourceRules } from "./parsers.js";
import { fetchUpstream } from "./request.js";
import type { ProviderScope } from "../types.js";

const base = "https://raw.githubusercontent.com/";
const community = base + "v2fly/domain-list-community/master/data/";
const compiled = base + "MetaCubeX/meta-rules-dat/meta/geo/geosite/";

async function download(url: string): Promise<string> {
  return fetchUpstream(url, {
    redirect: "error",
    extract(text) {
      if (text.length > 500_000 || text.trimStart().startsWith("<")) throw new Error("Invalid catalog");
      return text;
    }
  });
}

export interface Catalog {
  community: Set<string>;
  excluded: Set<string>;
  seen: Set<string>;
  agreedCount: number;
}

// The compiled list shares upstream data with v2fly. Use it to check publication
// and scope, but retain v2fly's tags and exact-host semantics.
export async function readCatalog(scope: ProviderScope, get = download): Promise<Catalog> {
  const name = scope === "cn" ? "category-ai-cn" : "category-ai-!cn";
  const root = community + name;
  const [raw, list] = await Promise.all([get(root), get(compiled + name + ".list")]);
  let includes = 0;
  const excluded = new Set<string>();
  const rules = await parseSourceRules(raw, "domain-list-community", {
    sourceUrl: root,
    onExcludedDomain: (host, exact) => excluded.add(exact ? host : "+." + host),
    fetchText: async (url) => {
      if (!url.startsWith(community) || !/^[a-z0-9!_-]+$/.test(url.slice(community.length)) || ++includes > 64) {
        throw new Error(`Invalid or excessive includes in ${name}`);
      }
      return get(url);
    }
  });
  const published = new Set(list.toLowerCase().split(/\s+/).filter(Boolean));
  const entries = [...rules.domain, ...rules.domainSuffix.map((domain) => "+." + domain)];
  // Publication lag must not hold back v2fly additions. Still use the
  // intersection to detect truncated feeds and keep the historic size baseline.
  const agreedCount = entries.filter((rule) => published.has(rule)).length;
  if (agreedCount < 50 || agreedCount < 0.7 * Math.max(entries.length, published.size)) {
    throw new Error(`Incomplete or inconsistent ${name} catalogs (${agreedCount} matches)`);
  }
  return { community: new Set(entries), excluded, seen: new Set([...entries, ...published, ...excluded]), agreedCount };
}
