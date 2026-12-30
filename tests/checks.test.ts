import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clashPayloadToInlineRules, extractSingBoxSamples } from "../scripts/checks/clients.ts";
import { validateFormatFile } from "../scripts/checks/formats.ts";
import { evaluateGuard, countRulesFromText } from "../scripts/checks/guard.ts";
import { checkMetadata } from "../scripts/checks/metadata.ts";
import { checkReadme, collectReadmeIds } from "../scripts/checks/readme.ts";

describe("guard", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "guard-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function checkRouting(sources: Record<string, object>) {
    for (const [provider, config] of Object.entries(sources)) {
      await writeFile(path.join(dir, provider + ".yaml"), JSON.stringify({ provider, name: provider, ...config }), "utf8");
    }
    return evaluateGuard({ input: dir, threshold: 30, ref: "HEAD", getFileAtRef: async () => null });
  }

  it("reports overlapping telemetry without blocking same-region coverage", async () => {
    const shared = { domain: ["challenges.cloudflare.com"], domainSuffix: ["intercom.io"] };
    const openai = { rules: { ...shared, domain: [...shared.domain, "o33249.ingest.us.sentry.io", "browser-intake-datadoghq.com"] } };
    const clean = await checkRouting({ openai, anthropic: { rules: shared } });
    assert.equal(clean.ok, true);
    assert.deepEqual(clean.domainOverlaps, []);
    const wide = await checkRouting({ openai, anthropic: { rules: {
      ...shared, domainSuffix: ["ingest.us.sentry.io"], domainKeyword: ["DataDog"]
    } } });
    assert.equal(wide.ok, true);
    assert.ok(wide.domainOverlaps.some((line) => line.includes("anthropic DOMAIN-SUFFIX,ingest.us.sentry.io also matches openai: o33249.ingest.us.sentry.io")));
    assert.ok(wide.domainOverlaps.some((line) => line.includes("anthropic DOMAIN-KEYWORD,DataDog also matches openai: browser-intake-datadoghq.com")));
  });

  it("rejects replacing a service's exact telemetry host with shared platform rules", async () => {
    const host = "events.shared.example";
    await writeFile(path.join(dir, "demo.yaml"), JSON.stringify({
      provider: "demo", name: "Demo", rules: { domainSuffix: ["shared.example"], domainKeyword: ["events"] }
    }), "utf8");
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD", getFileAtRef: async () => null,
      requiredCoverage: { demo: { hosts: [], exactHosts: [host] } }
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.coverageFailures, [{ provider: "demo", missing: ["DOMAIN," + host] }]);
  });

  it("protects telemetry fallbacks even when all known hosts still match", async () => {
    const host = "http-intake.logs.us5.datadoghq.com";
    await writeFile(path.join(dir, "demo.yaml"), JSON.stringify({
      provider: "demo", name: "Demo", rules: { domain: [host] }
    }), "utf8");
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD", getFileAtRef: async () => null,
      requiredCoverage: { demo: { hosts: [host], domainKeyword: ["datadog"] } }
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.coverageFailures, [{ provider: "demo", missing: ["DOMAIN-KEYWORD,datadog"] }]);
  });

  it("only permits the documented Trae suffix pair, not other hosts, owners or duplicate regional rules", async () => {
    const parent = { scope: "cn", rules: { domainSuffix: ["mchost.guru"] } };
    const sg = { rules: { domainSuffix: ["trae-api-sg.mchost.guru"] } };
    const pair = { "bytedance-ai-cn": parent, "bytedance-ai": sg };
    assert.equal((await checkRouting(pair)).ok, true);
    const result = await checkRouting({ ...pair, another: { rules: {
      domain: ["api.mchost.guru", "notmchost.guru"], domainSuffix: ["mchost.guru", "trae-api-sg.mchost.guru"]
    } } });
    assert.equal(result.ok, false);
    const regional = result.domainConflicts.filter((message) => message.includes("cross-region"));
    assert.equal(regional.length, 3);
    assert.ok(!regional.join(" ").includes("notmchost.guru"));
  });

  it("checks same-host regional collisions and keyword conflicts with discovered domains", async () => {
    const global = { catalogSize: 100, entries: ["telemetry.example.com"], missingSince: {} };
    await writeFile(path.join(dir, "_discovery.json"), JSON.stringify({ global, cn: { ...global, entries: [] } }), "utf8");
    const result = await checkRouting({
      alpha: { scope: "cn", rules: { domain: ["api.example.org"], domainKeyword: ["telemetry"] } },
      beta: { rules: { domain: ["api.example.org"] } }
    });
    assert.equal(result.ok, false);
    assert.equal(result.domainConflicts.length, 2);
    assert.ok(result.domainConflicts.join(" ").includes("global-discovered telemetry.example.com"));
  });

  it("counts every rule type across all groups", () => {
    const text = `
provider: demo
name: Demo
groups:
  - name: Core
    rules:
      domain: [a.com, b.com]
      domainSuffix: [c.com]
      domainKeyword: [foo]
      domainRegex: ['^x$']
      ipCidr: [1.2.3.0/24]
      ipCidr6: ['2001:db8::/32']
      asn: [12345]
  - name: Other
    rules:
      domain: [d.com]
`;
    assert.equal(countRulesFromText(text), 9);
  });

  it("returns ok=true when no provider crosses threshold", async () => {
    await writeFile(
      path.join(dir, "stable.yaml"),
      "provider: stable\nname: S\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [a.com, b.com, c.com]\n",
      "utf8"
    );
    const result = await evaluateGuard({
      input: dir,
      threshold: 30,
      ref: "HEAD",
      getFileAtRef: async () =>
        "provider: stable\nname: S\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [a.com, b.com, c.com]\n"
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.failures, []);
  });

  it("flags provider losing more than threshold percent", async () => {
    await writeFile(
      path.join(dir, "shrunk.yaml"),
      "provider: shrunk\nname: S\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [only-one.com]\n",
      "utf8"
    );
    const result = await evaluateGuard({
      input: dir,
      threshold: 30,
      ref: "HEAD",
      getFileAtRef: async () =>
        "provider: shrunk\nname: S\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [a.com, b.com, c.com, d.com, e.com]\n"
    });
    assert.equal(result.ok, false);
    assert.equal(result.failures.length, 1);
    assert.equal(result.failures[0]?.oldCount, 5);
    assert.equal(result.failures[0]?.newCount, 1);
    assert.ok(Math.abs(result.failures[0]!.dropPct - 80) < 0.5);
  });

  it("ignores provider yamls that did not exist in previous ref", async () => {
    await writeFile(
      path.join(dir, "brand-new.yaml"),
      "provider: brand-new\nname: N\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [a.com]\n",
      "utf8"
    );
    const result = await evaluateGuard({
      input: dir,
      threshold: 30,
      ref: "HEAD",
      getFileAtRef: async () => null
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.inspected, []);
  });

  it("flags dangerous broad domain suffixes", async () => {
    await writeFile(
      path.join(dir, "wide.yaml"),
      "provider: wide\nname: Wide\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [google.com]\n",
      "utf8"
    );
    const result = await evaluateGuard({
      input: dir,
      threshold: 30,
      ref: "HEAD",
      getFileAtRef: async () => null
    });

    assert.equal(result.ok, false);
    assert.equal(result.dangerousSuffixFailures.length, 1);
    assert.deepEqual(result.dangerousSuffixFailures[0]?.suffixes, ["google.com"]);
  });

  it("allows explicitly approved dangerous broad domain suffixes", async () => {
    await writeFile(
      path.join(dir, "wide.yaml"),
      "provider: wide\nname: Wide\nallowDangerousDomainSuffix: [google.com]\ngroups:\n  - name: Core\n    rules:\n      domainSuffix: [google.com]\n",
      "utf8"
    );
    const result = await evaluateGuard({
      input: dir,
      threshold: 30,
      ref: "HEAD",
      getFileAtRef: async () => null
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.dangerousSuffixFailures, []);
  });

  it("catches lost hosts and exact IPs even if the provider gains rules", async () => {
    await writeFile(path.join(dir, "demo.yaml"),
      `provider: demo
name: Demo
groups:
  - name: Core
    rules:
      domainSuffix: [example.com]
      domainKeyword: [example]
      ipCidr: [192.0.2.0/24]
      asn: [64512]
`, "utf8");
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD",
      requiredCoverage: { demo: { hosts: ["notexample.com"], ipCidr: ["192.0.2.1/32"] } },
      getFileAtRef: async () => "groups: [{name: Core, rules: {domain: [notexample.com], ipCidr: [192.0.2.1/32]}}]"
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.failures, []);
    assert.deepEqual(result.coverageFailures, [{ provider: "demo", missing: ["notexample.com", "192.0.2.1/32"] }]);
  });

  it("accepts exact and parent suffix matches across groups without a Git baseline", async () => {
    await writeFile(path.join(dir, "demo.yaml"),
      `provider: demo
name: Demo
groups:
  - name: Core
    rules: {domain: [API.EXAMPLE.ORG], domainSuffix: [example.com]}
  - name: Compatibility
    rules: {ipCidr: [192.0.2.1/32]}
`, "utf8");
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD",
      requiredCoverage: { demo: { hosts: ["api.example.org", "cdn.example.com"], ipCidr: ["192.0.2.1/32"] } },
      getFileAtRef: async () => null
    });
    assert.equal(result.ok, true);
  });

  it("fails if a required provider file disappears", async () => {
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD",
      requiredCoverage: { demo: { hosts: ["example.com"] } },
      getFileAtRef: async () => null
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.coverageFailures, [{ provider: "demo", missing: ["provider file"] }]);
  });

  it("rejects invalid threshold", async () => {
    await assert.rejects(evaluateGuard({ input: dir, threshold: -1, ref: "HEAD", getFileAtRef: async () => null }), /Invalid threshold/);
  });
});

describe("check-readme", () => {
  let root: string;
  let sourcesDir: string;
  let readmeFile: string;

  afterEach(() => rm(root, { recursive: true, force: true }));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "check-readme-"));
    sourcesDir = path.join(root, "sources");
    await mkdir(sourcesDir);
    readmeFile = path.join(root, "README.md");
  });

  it("succeeds when README and sources match", async () => {
    await writeFile(path.join(sourcesDir, "alpha.yaml"), "provider: alpha\nname: A\ngroups: [{name: Core, include: {domainSuffix: [a.com]}}]\n", "utf8");
    await writeFile(path.join(sourcesDir, "beta.yaml"), "provider: beta\nname: B\ngroups: [{name: Core, include: {domainSuffix: [b.com]}}]\n", "utf8");
    await writeFile(
      readmeFile,
      `# Title\n\n<!-- provider-list:start -->\n\n- Alpha (\`alpha\`)\n- Beta (\`beta\`)\n\n<!-- provider-list:end -->\n\n- Surge\n`,
      "utf8"
    );

    const result = await checkReadme(sourcesDir, readmeFile);
    assert.equal(result.ok, true);
    assert.equal(result.sourceCount, 2);
    assert.deepEqual(result.missingInReadme, []);
    assert.deepEqual(result.staleInReadme, []);
  });

  it("reports providers present in sources but missing from README", async () => {
    await writeFile(path.join(sourcesDir, "alpha.yaml"), "provider: alpha\nname: A\ngroups: [{name: Core, include: {domainSuffix: [a.com]}}]\n", "utf8");
    await writeFile(path.join(sourcesDir, "ghost.yaml"), "provider: ghost\nname: G\ngroups: [{name: Core, include: {domainSuffix: [g.com]}}]\n", "utf8");
    await writeFile(
      readmeFile,
      `<!-- provider-list:start -->\n\n- Alpha (\`alpha\`)\n\n<!-- provider-list:end -->\n\n- Surge\n`,
      "utf8"
    );

    const result = await checkReadme(sourcesDir, readmeFile);
    assert.equal(result.ok, false);
    assert.deepEqual(result.missingInReadme, ["ghost"]);
  });

  it("reports stale README entries no longer in sources", async () => {
    await writeFile(path.join(sourcesDir, "alpha.yaml"), "provider: alpha\nname: A\ngroups: [{name: Core, include: {domainSuffix: [a.com]}}]\n", "utf8");
    await writeFile(
      readmeFile,
      `<!-- provider-list:start -->\n\n- Alpha (\`alpha\`)\n- Removed (\`removed\`)\n\n<!-- provider-list:end -->\n\n- Surge\n`,
      "utf8"
    );

    const result = await checkReadme(sourcesDir, readmeFile);
    assert.equal(result.ok, false);
    assert.deepEqual(result.staleInReadme, ["removed"]);
  });

  it("collectReadmeIds extracts ids only from the provider section", () => {
    const text = `# Heading\n\nintro mentioning (\`fake\`)\n\n<!-- provider-list:start -->\n\n- A (\`alpha\`)\n- B (\`beta-test\`)\n\n<!-- provider-list:end -->\n\n- Surge (\`surge\`)\n`;
    const ids = collectReadmeIds(text);
    assert.deepEqual([...ids].sort(), ["alpha", "beta-test"]);
  });
});

describe("check-metadata", () => {
  let root: string;
  let sourcesDir: string;

  afterEach(() => rm(root, { recursive: true, force: true }));

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "check-metadata-"));
    sourcesDir = path.join(root, "sources");
    await mkdir(sourcesDir);
  });

  it("accepts valid categories and aliases", async () => {
    await writeFile(
      path.join(sourcesDir, "openai.yaml"),
      "provider: openai\nname: OpenAI\ncategories: [coding, model]\naliases: [chatgpt, codex]\ngroups: [{name: Core, include: {domainSuffix: [openai.com]}}]\n",
      "utf8"
    );

    const result = await checkMetadata(sourcesDir);
    assert.equal(result.ok, true);
    assert.deepEqual(result.errors, []);
  });

  it("accepts known scopes and rejects unknown scopes", async () => {
    await writeFile(
      path.join(sourcesDir, "cn-provider.yaml"),
      "provider: cn-provider\nname: CN Provider\nscope: cn\ngroups: [{name: Core, include: {domainSuffix: [cn.example]}}]\n",
      "utf8"
    );
    await writeFile(
      path.join(sourcesDir, "wrong-scope.yaml"),
      "provider: wrong-scope\nname: Wrong Scope\nscope: local\ngroups: [{name: Core, include: {domainSuffix: [wrong.example]}}]\n",
      "utf8"
    );

    const result = await checkMetadata(sourcesDir);
    assert.equal(result.ok, false);
    assert.ok(result.errors.join("\n").includes('invalid scope "local"'));
    assert.ok(!result.errors.join("\n").includes('invalid scope "cn"'));
  });

  it("treats categories as optional but rejects unknown values", async () => {
    await writeFile(
      path.join(sourcesDir, "no-cat.yaml"),
      "provider: no-cat\nname: NoCat\ngroups: [{name: Core, include: {domainSuffix: [no-cat.example]}}]\n",
      "utf8"
    );
    await writeFile(
      path.join(sourcesDir, "wrong.yaml"),
      "provider: wrong\nname: Wrong\ncategories: [unknown]\ngroups: [{name: Core, include: {domainSuffix: [wrong.example]}}]\n",
      "utf8"
    );

    const result = await checkMetadata(sourcesDir);
    assert.equal(result.ok, false);
    assert.ok(!result.errors.join("\n").includes("categories must contain at least one"));
    assert.ok(result.errors.join("\n").includes('invalid category "unknown"'));
  });

  it("rejects duplicate aliases and alias collisions", async () => {
    await writeFile(
      path.join(sourcesDir, "alpha.yaml"),
      "provider: alpha\nname: Alpha\ncategories: [coding]\naliases: [same, same]\ngroups: [{name: Core, include: {domainSuffix: [alpha.example]}}]\n",
      "utf8"
    );
    await writeFile(
      path.join(sourcesDir, "beta.yaml"),
      "provider: beta\nname: Beta\ncategories: [coding]\naliases: [same]\ngroups: [{name: Core, include: {domainSuffix: [beta.example]}}]\n",
      "utf8"
    );

    const result = await checkMetadata(sourcesDir);
    assert.equal(result.ok, false);
    assert.ok(result.errors.join("\n").includes('duplicate alias "same"'));
    assert.ok(result.errors.join("\n").includes('alias "same" is already used by provider "alpha"'));
  });
});

describe("check-formats", () => {
  it("accepts merged sing-box address rules with separate process_name and rejects mixed AND rules", () => {
    const valid = JSON.stringify({
      version: 2,
      rules: [
        { domain: ["api.openai.com"], domain_suffix: ["openai.com"], ip_cidr: ["160.79.104.0/21"] },
        { process_name: ["ChatGPT.exe"] }
      ]
    });
    assert.deepEqual(validateFormatFile("sing-box", "openai", valid), []);

    const mixedAnd = JSON.stringify({
      version: 2,
      rules: [{ domain_suffix: ["openai.com"], process_name: ["ChatGPT.exe"] }]
    });
    const mixedErrors = validateFormatFile("sing-box", "openai", mixedAnd);
    assert.ok(mixedErrors.some((error) => error.includes("AND semantics")));

    const splitAddress = JSON.stringify({
      version: 2,
      rules: [{ domain: ["api.openai.com"] }, { domain_suffix: ["openai.com"] }]
    });
    const splitErrors = validateFormatFile("sing-box", "openai", splitAddress);
    assert.ok(splitErrors.some((error) => error.includes("merged into a single rule object")));
  });

  it("enforces format-specific constraints for Surfboard, Quantumult X, and Egern", () => {
    const badSurfboard = "DOMAIN,api.openai.com\nPROCESS-NAME,ChatGPT.exe\nIP-CIDR,1.2.3.0/24,no-resolve\n";
    const surfboardErrors = validateFormatFile("surfboard", "openai", badSurfboard);
    assert.equal(surfboardErrors.length, 2);

    const badQx = "HOST,api.openai.com,wrong-policy\nIP-CIDR,1.2.3.0/24,openai\n";
    const qxErrors = validateFormatFile("quantumult-x", "openai", badQx);
    assert.equal(qxErrors.length, 2);

    const badEgern = 'domain_suffix_set:\n  - "openai.com"\nip_cidr_set:\n  - "1.2.3.0/24"\n';
    const egernErrors = validateFormatFile("egern", "openai", badEgern);
    assert.ok(egernErrors.some((error) => error.includes("no_resolve: true")));
  });
});

describe("verify-clients helpers", () => {
  it("extracts OR match probes across all sing-box destination address types", () => {
    const probes = extractSingBoxSamples({
      version: 2,
      rules: [
        {
          domain: ["api.openai.com"],
          domain_suffix: ["openai.com"],
          domain_keyword: ["openai"],
          domain_regex: ["^chatgpt-async-webps-prod-\\S+-\\d+\\.webpubsub\\.azure\\.com$"],
          ip_cidr: ["160.79.104.0/21", "2607:6bc0::/32"]
        },
        { process_name: ["ChatGPT.exe"] }
      ]
    });

    assert.deepEqual(
      probes.map((probe) => [probe.kind, probe.query, probe.expectMatch]),
      [
        ["domain", "api.openai.com", true],
        ["domain_suffix", "probe.openai.com", true],
        ["domain_keyword", "probe-openai-probe.invalid", true],
        ["domain_regex", "chatgpt-async-webps-prod-eastus-1.webpubsub.azure.com", true],
        ["ip_cidr(v4)", "160.79.104.0", true],
        ["ip_cidr(v6)", "2607:6bc0::", true],
        ["negative-domain", "not-an-ai-domain.invalid", false],
        ["negative-ip", "198.51.100.1", false]
      ]
    );
  });

  it("converts Clash payload entries to inline Mihomo rules preserving no-resolve", () => {
    assert.deepEqual(
      clashPayloadToInlineRules([
        "DOMAIN,api.openai.com",
        "IP-CIDR,160.79.104.0/21,no-resolve",
        "IP-ASN,399358,no-resolve"
      ]),
      [
        "DOMAIN,api.openai.com,DIRECT",
        "IP-CIDR,160.79.104.0/21,DIRECT,no-resolve",
        "IP-ASN,399358,DIRECT,no-resolve"
      ]
    );
  });
});
