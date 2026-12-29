import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateProviders, aggregateProvidersByCategory, aggregateProvidersByScope, loadAllProviders, mergeRuleSets, providerToTarget } from "../scripts/data.ts";
import { missingCoverage } from "../scripts/checks/coverage.ts";
import { render } from "../scripts/generators/index.ts";
import type { ProviderSource } from "../scripts/types.ts";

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

    assert.equal(rendered.extension, "yaml");
    assert.ok(rendered.content.includes("DOMAIN,api.anthropic.com"));
    assert.ok(rendered.content.includes("DOMAIN-SUFFIX,anthropic.com"));
    assert.ok(rendered.content.includes("IP-CIDR,203.0.113.0/24,no-resolve"));
    assert.ok(rendered.content.includes("IP-ASN,399358,no-resolve"));
  });

  it("renders sing-box source rule set json with merged destination address rules and without unsupported ASN rules", () => {
    const rendered = render("sing-box", providerToTarget(anthropic));
    const parsed = JSON.parse(rendered.content);

    assert.equal(parsed.version, 2);
    assert.deepEqual(parsed.rules, [
      {
        domain: ["api.anthropic.com"],
        domain_suffix: ["anthropic.com"],
        domain_keyword: ["claude"],
        ip_cidr: ["203.0.113.0/24", "2001:db8::/32"]
      }
    ]);
    assert.equal(parsed.rules.every((rule: Record<string, string[]>) => !("asn" in rule)), true);
    assert.equal(parsed.rules.every((rule: Record<string, string[]>) => !("ip_asn" in rule)), true);
  });

  it("renders quantumult x with the file ID as per-line policy", () => {
    const rendered = render("quantumult-x", providerToTarget(anthropic));

    assert.ok(rendered.content.includes("HOST,api.anthropic.com,anthropic\n"));
    assert.ok(rendered.content.includes("HOST-SUFFIX,anthropic.com,anthropic\n"));
    assert.ok(rendered.content.includes("HOST-KEYWORD,claude,anthropic\n"));
    assert.ok(rendered.content.includes("IP-CIDR,203.0.113.0/24,anthropic,no-resolve\n"));
    assert.ok(rendered.content.includes("IP6-CIDR,2001:db8::/32,anthropic,no-resolve\n"));
    assert.ok(rendered.content.includes("IP-ASN,399358,anthropic,no-resolve\n"));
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

      assert.ok(lines.length > 0);
      assert.equal(lines.every((line) => line.split(",")[2] === target.id), true);
    }
  });

  it("renders Surfboard remote rules with bare CIDRs and no target or ASN", () => {
    const rendered = render("surfboard", providerToTarget(anthropic));
    const rules = rendered.content.split("\n").filter((line) => line && !line.startsWith("#"));

    assert.equal(rendered.extension, "list");
    assert.deepEqual(rules, [
      "DOMAIN,api.anthropic.com",
      "DOMAIN-SUFFIX,anthropic.com",
      "DOMAIN-KEYWORD,claude",
      "IP-CIDR,203.0.113.0/24",
      "IP-CIDR6,2001:db8::/32"
    ]);
  });

  it("renders shadowrocket without per-line policy", () => {
    const rendered = render("shadowrocket", providerToTarget(anthropic));

    assert.equal(rendered.extension, "list");
    assert.ok(rendered.content.includes("DOMAIN,api.anthropic.com\n"));
    assert.ok(rendered.content.includes("DOMAIN-SUFFIX,anthropic.com\n"));
    assert.ok(rendered.content.includes("IP-CIDR,203.0.113.0/24,no-resolve"));
    assert.ok(rendered.content.includes("IP-CIDR6,2001:db8::/32,no-resolve"));
    assert.ok(rendered.content.includes("IP-ASN,399358,no-resolve"));
  });

  it("renders loon without per-line policy", () => {
    const rendered = render("loon", providerToTarget(anthropic));

    assert.ok(rendered.content.includes("DOMAIN,api.anthropic.com\n"));
    assert.ok(rendered.content.includes("DOMAIN-SUFFIX,anthropic.com\n"));
    assert.ok(rendered.content.includes("IP-CIDR,203.0.113.0/24,no-resolve"));
  });

  it("renders stash like surge (without per-line policy)", () => {
    const rendered = render("stash", providerToTarget(anthropic));

    assert.equal(rendered.extension, "list");
    assert.ok(rendered.content.includes("DOMAIN,api.anthropic.com\n"));
    assert.ok(rendered.content.includes("DOMAIN-SUFFIX,anthropic.com\n"));
    assert.ok(rendered.content.includes("IP-CIDR,203.0.113.0/24,no-resolve"));
    assert.ok(rendered.content.includes("IP-ASN,399358,no-resolve"));
  });

  it("renders Egern YAML rule set", () => {
    const rendered = render("egern", providerToTarget(anthropic));

    assert.equal(rendered.extension, "yaml");
    assert.ok(rendered.content.includes("no_resolve: true"));
    assert.ok(rendered.content.includes("domain_set:\n  - \"api.anthropic.com\""));
    assert.ok(rendered.content.includes("domain_suffix_set:\n  - \"anthropic.com\""));
    assert.ok(rendered.content.includes("domain_keyword_set:\n  - \"claude\""));
    assert.ok(rendered.content.includes("ip_cidr_set:\n  - \"203.0.113.0/24\""));
    assert.ok(rendered.content.includes("ip_cidr6_set:\n  - \"2001:db8::/32\""));
    assert.ok(rendered.content.includes("asn_set:\n  - \"AS399358\""));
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

    assert.ok(render("clash", target).content.includes("DOMAIN-REGEX,^example-\\d+\\.foo\\.com$"));
    const singBox = JSON.parse(render("sing-box", target).content);
    assert.deepEqual(singBox.rules[0].domain_regex, ["^example-\\d+\\.foo\\.com$"]);

    const egern = render("egern", target).content;
    assert.ok(egern.includes("domain_regex_set:\n  - \"^example-\\\\d+\\\\.foo\\\\.com$\""));

    for (const format of ["surge", "surfboard", "loon", "shadowrocket", "stash", "quantumult-x"] as const) {
      assert.ok(!render(format, target).content.includes("REGEX"));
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
      assert.ok(render(format, target).content.includes("PROCESS-NAME,Claude.exe"));
    }

    assert.deepEqual(JSON.parse(render("sing-box", target).content).rules, [
      { domain_suffix: ["claude.ai"] },
      { process_name: ["Claude.exe", "Claude", "claude"] }
    ]);

    const combinedSingBox = JSON.parse(
      render("sing-box", {
        ...target,
        rules: {
          ...anthropic.rules,
          processName: ["Claude.exe", "Claude", "claude"]
        }
      }).content
    );
    assert.deepEqual(combinedSingBox.rules, [
      {
        domain: ["api.anthropic.com"],
        domain_suffix: ["anthropic.com"],
        domain_keyword: ["claude"],
        ip_cidr: ["203.0.113.0/24", "2001:db8::/32"]
      },
      { process_name: ["Claude.exe", "Claude", "claude"] }
    ]);
    // Surfboard matches Android packages rather than desktop processes.
    assert.ok(!render("surfboard", target).content.includes("PROCESS-NAME"));
    // These clients currently have no process-name rule-set syntax.
    assert.ok(!render("egern", target).content.includes("process_name"));
    assert.ok(!render("quantumult-x", target).content.includes("PROCESS-NAME"));
  });

  it("aggregates providers into all", () => {
    const target = aggregateProviders([anthropic, fixtureIde, minimax]);
    const rendered = render("surge", target);

    assert.equal(target.id, "all");
    assert.ok(rendered.content.includes("# Anthropic / Core"));
    assert.ok(rendered.content.includes("# Fixture IDE / Core"));
    assert.ok(rendered.content.includes("DOMAIN,api.anthropic.com"));
    assert.ok(rendered.content.includes("DOMAIN,api.fixture-ide.test"));
    assert.ok(rendered.content.includes("DOMAIN,api.minimax.io"));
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

    assert.ok(global.rules.domain.includes("api.anthropic.com"));
    assert.ok(!global.rules.domain.includes("api.minimax.io"));
    assert.deepEqual(cn.rules.domain, ["api.minimax.io", "api.minimaxi.com"]);
    assert.deepEqual(providerToTarget(minimax).rules.domain, ["api.minimax.io", "api.minimaxi.com"]);
  });

  it("aggregates providers by category across global and cn scopes", () => {
    const targets = aggregateProvidersByCategory([anthropic, fixtureIde, minimax]);

    assert.deepEqual(targets.map((target) => target.id), ["coding", "model", "media"]);
    assert.ok(render("surge", targets[0]!).content.includes("DOMAIN,api.fixture-ide.test"));
    assert.ok(render("surge", targets[1]!).content.includes("DOMAIN,api.anthropic.com"));
    assert.ok(render("surge", targets[1]!).content.includes("DOMAIN,api.minimax.io"));
    assert.ok(render("surge", targets[2]!).content.includes("DOMAIN,api.minimax.io"));
    assert.ok(!targets[0]!.rules.domain.includes("api.minimax.io"));
    assert.ok(!targets[1]!.rules.domain.includes("api.fixture-ide.test"));
    assert.ok(!targets[2]!.rules.domain.includes("api.anthropic.com"));
  });

  it("intersects category with scope and uses the combined Quantumult X policy", () => {
    const providers = [anthropic, fixtureIde, minimax];
    const overseas = aggregateProvidersByCategory(providers, "global");
    const china = aggregateProvidersByCategory(providers, "cn");

    assert.deepEqual(overseas.map((target) => target.id), ["global-coding", "global-model"]);
    assert.deepEqual(china.map((target) => target.id), ["cn-model", "cn-media"]);
    assert.ok(overseas[0]!.rules.domain.includes("api.fixture-ide.test"));
    assert.deepEqual(overseas[1]!.rules.domain, ["api.anthropic.com"]);
    for (const target of china) {
      assert.deepEqual(target.rules.domain, ["api.minimax.io", "api.minimaxi.com"]);
      assert.ok(render("quantumult-x", target).content.includes(`HOST,api.minimax.io,${target.id}\n`));
    }
    assert.deepEqual(aggregateProvidersByCategory([], "cn"), []);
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

    assert.equal(rendered.content.match(/DOMAIN,api\.anthropic\.com/g)?.length, 1);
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

    assert.deepEqual(merged.domain, ["api.anthropic.com", "api.fixture-ide.test"]);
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
  assert.deepEqual(missing("model", [...overseas, ...china]), []);
  assert.deepEqual(missing("global-model", overseas), []);
  assert.deepEqual(missing("cn-model", china), []);
  assert.deepEqual(missing("global-model", china), china);
  assert.deepEqual(missing("cn-model", overseas), overseas);
});

it("keeps the ClawHub China redirect and its destination out of overseas subscriptions", async () => {
  const providers = await loadAllProviders("data/providers");
  const global = aggregateProvidersByScope(providers, "global", "global", "Global", "");
  const cn = aggregateProvidersByScope(providers, "cn", "cn", "China", "");
  const registry = ["clawhub.ai", "clawhub.com", "www.clawhub.com"];
  const mirror = ["mirror-cn.clawhub.com", "cn.clawhub-mirror.com"];
  assert.deepEqual(missingCoverage({ hosts: registry }, global.rules), []);
  assert.deepEqual(missingCoverage({ hosts: mirror }, cn.rules), []);
  assert.deepEqual(missingCoverage({ hosts: registry }, cn.rules), registry);
  assert.deepEqual(missingCoverage({ hosts: mirror }, global.rules), mirror);
});
