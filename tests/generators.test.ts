import { describe, expect, it } from "vitest";
import { aggregateProviders, aggregateProvidersByCategory, aggregateProvidersByScope, loadAllProviders, mergeRuleSets, providerToTarget } from "../scripts/data.js";
import { missingCoverage } from "../scripts/checks/coverage.js";
import { render } from "../scripts/generators/index.js";
import type { ProviderSource } from "../scripts/types.js";

const anthropic: ProviderSource = {
  provider: "anthropic",
  name: "Anthropic",
  categories: ["coding", "model"],
  aliases: [],
  allowDangerousDomainSuffix: [],
  groups: [
    {
      name: "Core",
      rules: {
        domain: ["api.anthropic.com"],
        domainSuffix: ["anthropic.com"],
        domainKeyword: ["claude"],
        domainRegex: [],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    },
    {
      name: "Network",
      rules: {
        domain: [],
        domainSuffix: [],
        domainKeyword: [],
        domainRegex: [],
        processName: [],
        ipCidr: ["203.0.113.0/24"],
        ipCidr6: ["2001:db8::/32"],
        asn: [399358]
      }
    }
  ],
  rules: {
    domain: ["api.anthropic.com"],
    domainSuffix: ["anthropic.com"],
    domainKeyword: ["claude"],
    domainRegex: [],
    processName: [],
    ipCidr: ["203.0.113.0/24"],
    ipCidr6: ["2001:db8::/32"],
    asn: [399358]
  }
};

const fixtureIde: ProviderSource = {
  provider: "fixture-ide",
  name: "Fixture IDE",
  categories: ["coding"],
  aliases: [],
  allowDangerousDomainSuffix: [],
  groups: [
    {
      name: "Core",
      rules: {
        domain: ["api.fixture-ide.test"],
        domainSuffix: ["fixture-ide.test"],
        domainKeyword: [],
        domainRegex: [],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    }
  ],
  rules: {
    domain: ["api.fixture-ide.test"],
    domainSuffix: ["fixture-ide.test"],
    domainKeyword: [],
    domainRegex: [],
    processName: [],
    ipCidr: [],
    ipCidr6: [],
    asn: []
  }
};

const minimax: ProviderSource = {
  provider: "minimax",
  name: "MiniMax",
  scope: "cn",
  categories: ["model", "media"],
  aliases: ["hailuo"],
  allowDangerousDomainSuffix: [],
  groups: [
    {
      name: "Core",
      rules: {
        domain: ["api.minimax.io", "api.minimaxi.com"],
        domainSuffix: [],
        domainKeyword: [],
        domainRegex: [],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    }
  ],
  rules: {
    domain: ["api.minimax.io", "api.minimaxi.com"],
    domainSuffix: [],
    domainKeyword: [],
    domainRegex: [],
    processName: [],
    ipCidr: [],
    ipCidr6: [],
    asn: []
  }
};

describe("generators", () => {
  it("renders clash payload rules", () => {
    const rendered = render("clash", providerToTarget(anthropic));

    expect(rendered.extension).toBe("yaml");
    expect(rendered.content).toContain("DOMAIN,api.anthropic.com");
    expect(rendered.content).toContain("DOMAIN-SUFFIX,anthropic.com");
    expect(rendered.content).toContain("IP-CIDR,203.0.113.0/24,no-resolve");
    expect(rendered.content).toContain("IP-ASN,399358,no-resolve");
  });

  it("renders sing-box source rule set json without unsupported ASN rules", () => {
    const rendered = render("sing-box", providerToTarget(anthropic));
    const parsed = JSON.parse(rendered.content);

    expect(parsed.version).toBe(2);
    expect(parsed.rules).toEqual([
      { domain: ["api.anthropic.com"] },
      { domain_suffix: ["anthropic.com"] },
      { domain_keyword: ["claude"] },
      { ip_cidr: ["203.0.113.0/24", "2001:db8::/32"] }
    ]);
    expect(parsed.rules.every((rule: Record<string, string[]>) => !("asn" in rule))).toBe(true);
    expect(parsed.rules.every((rule: Record<string, string[]>) => !("ip_asn" in rule))).toBe(true);
  });

  it("renders quantumult x with the file ID as per-line policy", () => {
    const rendered = render("quantumult-x", providerToTarget(anthropic));

    expect(rendered.content).toContain("HOST,api.anthropic.com,anthropic\n");
    expect(rendered.content).toContain("HOST-SUFFIX,anthropic.com,anthropic\n");
    expect(rendered.content).toContain("HOST-KEYWORD,claude,anthropic\n");
    expect(rendered.content).toContain("IP-CIDR,203.0.113.0/24,anthropic,no-resolve\n");
    expect(rendered.content).toContain("IP6-CIDR,2001:db8::/32,anthropic,no-resolve\n");
    expect(rendered.content).toContain("IP-ASN,399358,anthropic,no-resolve\n");
  });

  it("uses the aggregate file policy for every quantumult x provider group", () => {
    const providers = [anthropic, fixtureIde, minimax];
    const targets = [
      aggregateProviders(providers),
      aggregateProvidersByScope(providers, "global", "global", "Global", ""),
      aggregateProvidersByScope(providers, "cn", "cn", "China", ""),
      ...aggregateProvidersByCategory(providers)
    ];

    for (const target of targets) {
      const lines = render("quantumult-x", target).content
        .split("\n")
        .filter((line) => line && !line.startsWith("#"));

      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((line) => line.split(",")[2] === target.id)).toBe(true);
    }
  });

  it("renders Surfboard remote rules with bare CIDRs and no target or ASN", () => {
    const rendered = render("surfboard", providerToTarget(anthropic));
    const rules = rendered.content.split("\n").filter((line) => line && !line.startsWith("#"));

    expect(rendered.extension).toBe("list");
    expect(rules).toEqual([
      "DOMAIN,api.anthropic.com",
      "DOMAIN-SUFFIX,anthropic.com",
      "DOMAIN-KEYWORD,claude",
      "IP-CIDR,203.0.113.0/24",
      "IP-CIDR6,2001:db8::/32"
    ]);
  });

  it("renders shadowrocket without per-line policy", () => {
    const rendered = render("shadowrocket", providerToTarget(anthropic));

    expect(rendered.extension).toBe("list");
    expect(rendered.content).toContain("DOMAIN,api.anthropic.com\n");
    expect(rendered.content).toContain("DOMAIN-SUFFIX,anthropic.com\n");
    expect(rendered.content).toContain("IP-CIDR,203.0.113.0/24,no-resolve");
    expect(rendered.content).toContain("IP-CIDR6,2001:db8::/32,no-resolve");
    expect(rendered.content).toContain("IP-ASN,399358,no-resolve");
  });

  it("renders loon without per-line policy", () => {
    const rendered = render("loon", providerToTarget(anthropic));

    expect(rendered.content).toContain("DOMAIN,api.anthropic.com\n");
    expect(rendered.content).toContain("DOMAIN-SUFFIX,anthropic.com\n");
    expect(rendered.content).toContain("IP-CIDR,203.0.113.0/24,no-resolve");
  });

  it("renders stash like surge (without per-line policy)", () => {
    const rendered = render("stash", providerToTarget(anthropic));

    expect(rendered.extension).toBe("list");
    expect(rendered.content).toContain("DOMAIN,api.anthropic.com\n");
    expect(rendered.content).toContain("DOMAIN-SUFFIX,anthropic.com\n");
    expect(rendered.content).toContain("IP-CIDR,203.0.113.0/24,no-resolve");
    expect(rendered.content).toContain("IP-ASN,399358,no-resolve");
  });

  it("renders Egern YAML rule set", () => {
    const rendered = render("egern", providerToTarget(anthropic));

    expect(rendered.extension).toBe("yaml");
    expect(rendered.content).toContain("no_resolve: true");
    expect(rendered.content).toContain("domain_set:\n  - \"api.anthropic.com\"");
    expect(rendered.content).toContain("domain_suffix_set:\n  - \"anthropic.com\"");
    expect(rendered.content).toContain("domain_keyword_set:\n  - \"claude\"");
    expect(rendered.content).toContain("ip_cidr_set:\n  - \"203.0.113.0/24\"");
    expect(rendered.content).toContain("ip_cidr6_set:\n  - \"2001:db8::/32\"");
    expect(rendered.content).toContain("asn_set:\n  - \"AS399358\"");
  });

  it("emits domain-regex only in formats with first-class regex support", () => {
    const provider: ProviderSource = {
      provider: "regex-test",
      name: "Regex Test",
      groups: [
        {
          name: "Core",
          rules: {
            domain: [],
            domainSuffix: [],
            domainKeyword: [],
            domainRegex: ["^example-\\d+\\.foo\\.com$"],
            processName: [],
            ipCidr: [],
            ipCidr6: [],
            asn: []
          }
        }
      ],
      rules: {
        domain: [],
        domainSuffix: [],
        domainKeyword: [],
        domainRegex: ["^example-\\d+\\.foo\\.com$"],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    };
    const target = providerToTarget(provider);

    expect(render("clash", target).content).toContain("DOMAIN-REGEX,^example-\\d+\\.foo\\.com$");
    const singBox = JSON.parse(render("sing-box", target).content);
    expect(singBox.rules[0].domain_regex).toEqual(["^example-\\d+\\.foo\\.com$"]);

    const egern = render("egern", target).content;
    expect(egern).toContain("domain_regex_set:\n  - \"^example-\\\\d+\\\\.foo\\\\.com$\"");

    for (const format of ["surge", "surfboard", "loon", "shadowrocket", "stash", "quantumult-x"] as const) {
      expect(render(format, target).content).not.toContain("REGEX");
    }
  });

  it("renders exact process names only in supported formats", () => {
    const provider: ProviderSource = {
      provider: "process-test",
      name: "Process Test",
      groups: [
        {
          name: "Core",
          rules: {
            domain: [],
            domainSuffix: ["claude.ai"],
            domainKeyword: [],
            domainRegex: [],
            processName: ["Claude.exe", "Claude", "claude"],
            ipCidr: [],
            ipCidr6: [],
            asn: []
          }
        }
      ],
      rules: {
        domain: [],
        domainSuffix: ["claude.ai"],
        domainKeyword: [],
        domainRegex: [],
        processName: ["Claude.exe", "Claude", "claude"],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    };
    const target = providerToTarget(provider);

    for (const format of ["surge", "clash", "loon", "shadowrocket", "stash"] as const) {
      expect(render(format, target).content).toContain("PROCESS-NAME,Claude.exe");
    }

    expect(JSON.parse(render("sing-box", target).content).rules).toEqual([
      { domain_suffix: ["claude.ai"] },
      { process_name: ["Claude.exe", "Claude", "claude"] }
    ]);
    // Surfboard matches Android packages rather than desktop processes.
    expect(render("surfboard", target).content).not.toContain("PROCESS-NAME");
    // These clients currently have no process-name rule-set syntax.
    expect(render("egern", target).content).not.toContain("process_name");
    expect(render("quantumult-x", target).content).not.toContain("PROCESS-NAME");
  });

  it("aggregates providers into all", () => {
    const target = aggregateProviders([anthropic, fixtureIde, minimax]);
    const rendered = render("surge", target);

    expect(target.id).toBe("all");
    expect(rendered.content).toContain("# Anthropic / Core");
    expect(rendered.content).toContain("# Fixture IDE / Core");
    expect(rendered.content).toContain("DOMAIN,api.anthropic.com");
    expect(rendered.content).toContain("DOMAIN,api.fixture-ide.test");
    expect(rendered.content).toContain("DOMAIN,api.minimax.io");
  });

  it("aggregates global and cn providers into separate scope targets", () => {
    const providers = [anthropic, minimax];
    const global = aggregateProvidersByScope(
      providers,
      "global",
      "global",
      "Global AI Providers",
      "Aggregated global AI provider rules."
    );
    const cn = aggregateProvidersByScope(
      providers,
      "cn",
      "cn",
      "China AI Providers",
      "Aggregated China AI provider rules."
    );

    expect(global.rules.domain).toContain("api.anthropic.com");
    expect(global.rules.domain).not.toContain("api.minimax.io");
    expect(cn.rules.domain).toEqual(["api.minimax.io", "api.minimaxi.com"]);
    expect(providerToTarget(minimax).rules.domain).toEqual(["api.minimax.io", "api.minimaxi.com"]);
  });

  it("aggregates providers by category across global and cn scopes", () => {
    const targets = aggregateProvidersByCategory([anthropic, fixtureIde, minimax]);

    expect(targets.map((target) => target.id)).toEqual(["coding", "model", "media"]);
    expect(render("surge", targets[0]!).content).toContain("DOMAIN,api.fixture-ide.test");
    expect(render("surge", targets[1]!).content).toContain("DOMAIN,api.anthropic.com");
    expect(render("surge", targets[1]!).content).toContain("DOMAIN,api.minimax.io");
    expect(render("surge", targets[2]!).content).toContain("DOMAIN,api.minimax.io");
    expect(targets[0]!.rules.domain).not.toContain("api.minimax.io");
    expect(targets[1]!.rules.domain).not.toContain("api.fixture-ide.test");
    expect(targets[2]!.rules.domain).not.toContain("api.anthropic.com");
  });

  it("intersects category with scope and uses the combined Quantumult X policy", () => {
    const providers = [anthropic, fixtureIde, minimax];
    const overseas = aggregateProvidersByCategory(providers, "global");
    const china = aggregateProvidersByCategory(providers, "cn");

    expect(overseas.map((target) => target.id)).toEqual(["global-coding", "global-model"]);
    expect(china.map((target) => target.id)).toEqual(["cn-model", "cn-media"]);
    expect(overseas[0]!.rules.domain).toContain("api.fixture-ide.test");
    expect(overseas[1]!.rules.domain).toEqual(["api.anthropic.com"]);
    for (const target of china) {
      expect(target.rules.domain).toEqual(["api.minimax.io", "api.minimaxi.com"]);
      expect(render("quantumult-x", target).content).toContain(`HOST,api.minimax.io,${target.id}\n`);
    }
    expect(aggregateProvidersByCategory([], "cn")).toEqual([]);
  });

  it("deduplicates rendered all rules across provider groups", () => {
    const duplicated: ProviderSource = {
      provider: "duplicated",
      name: "Duplicated",
      groups: [
        {
          name: "Third-Party",
          rules: {
            domain: ["api.anthropic.com"],
            domainSuffix: [],
            domainKeyword: [],
            domainRegex: [],
            processName: [],
            ipCidr: [],
            ipCidr6: [],
            asn: []
          }
        }
      ],
      rules: {
        domain: ["api.anthropic.com"],
        domainSuffix: [],
        domainKeyword: [],
        domainRegex: [],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    };
    const target = aggregateProviders([anthropic, duplicated]);
    const rendered = render("surge", target);

    expect(rendered.content.match(/DOMAIN,api\.anthropic\.com/g)).toHaveLength(1);
  });

  it("deduplicates and sorts merged rules", () => {
    const merged = mergeRuleSets([
      anthropic.rules,
      {
        domain: ["API.Anthropic.com", "api.fixture-ide.test"],
        domainSuffix: [],
        domainKeyword: [],
        domainRegex: [],
        processName: [],
        ipCidr: [],
        ipCidr6: [],
        asn: []
      }
    ]);

    expect(merged.domain).toEqual(["api.anthropic.com", "api.fixture-ide.test"]);
  });
});

it("routes model APIs through both the combined and the correct regional subscriptions", async () => {
  const providers = await loadAllProviders("data/providers");
  const targets = [
    ...aggregateProvidersByCategory(providers),
    ...aggregateProvidersByCategory(providers, "global"),
    ...aggregateProvidersByCategory(providers, "cn")
  ];
  const overseas = ["api.grok.com", "api.x.ai", "api.perplexity.ai", "api.poe.com", "api.typesafe.ai", "api.you.com"];
  const china = ["api.deepseek.com"];
  const missing = (id: string, hosts: string[]) => missingCoverage({ hosts }, targets.find((t) => t.id === id)!.rules);
  expect(missing("model", [...overseas, ...china])).toEqual([]);
  expect(missing("global-model", overseas)).toEqual([]);
  expect(missing("cn-model", china)).toEqual([]);
  expect(missing("global-model", china)).toEqual(china);
  expect(missing("cn-model", overseas)).toEqual(overseas);
});

it("keeps the ClawHub China redirect and its destination out of overseas subscriptions", async () => {
  const providers = await loadAllProviders("data/providers");
  const global = aggregateProvidersByScope(providers, "global", "global", "Global", "");
  const cn = aggregateProvidersByScope(providers, "cn", "cn", "China", "");
  const registry = ["clawhub.ai", "clawhub.com", "www.clawhub.com"];
  const mirror = ["mirror-cn.clawhub.com", "cn.clawhub-mirror.com"];
  expect(missingCoverage({ hosts: registry }, global.rules)).toEqual([]);
  expect(missingCoverage({ hosts: mirror }, cn.rules)).toEqual([]);
  expect(missingCoverage({ hosts: registry }, cn.rules)).toEqual(registry);
  expect(missingCoverage({ hosts: mirror }, global.rules)).toEqual(mirror);
});
