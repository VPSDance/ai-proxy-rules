import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluateGuard, countRulesFromText } from "../scripts/checks/guard.js";
import { checkMetadata } from "../scripts/checks/metadata.js";
import { checkReadme, collectReadmeIds } from "../scripts/checks/readme.js";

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
    expect(clean.ok).toBe(true);
    expect(clean.domainOverlaps).toEqual([]);
    const wide = await checkRouting({ openai, anthropic: { rules: {
      ...shared, domainSuffix: ["ingest.us.sentry.io"], domainKeyword: ["DataDog"]
    } } });
    expect(wide.ok).toBe(true);
    expect(wide.domainOverlaps).toEqual(expect.arrayContaining([
      expect.stringContaining("anthropic DOMAIN-SUFFIX,ingest.us.sentry.io also matches openai: o33249.ingest.us.sentry.io"),
      expect.stringContaining("anthropic DOMAIN-KEYWORD,DataDog also matches openai: browser-intake-datadoghq.com")
    ]));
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
    expect(result.ok).toBe(false);
    expect(result.coverageFailures).toEqual([{ provider: "demo", missing: ["DOMAIN," + host] }]);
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
    expect(result.ok).toBe(false);
    expect(result.coverageFailures).toEqual([{ provider: "demo", missing: ["DOMAIN-KEYWORD,datadog"] }]);
  });

  it("only permits the documented Trae suffix pair, not other hosts, owners or duplicate regional rules", async () => {
    const parent = { scope: "cn", rules: { domainSuffix: ["mchost.guru"] } };
    const sg = { rules: { domainSuffix: ["trae-api-sg.mchost.guru"] } };
    const pair = { "bytedance-ai-cn": parent, "bytedance-ai": sg };
    expect((await checkRouting(pair)).ok).toBe(true);
    const result = await checkRouting({ ...pair, another: { rules: {
      domain: ["api.mchost.guru", "notmchost.guru"], domainSuffix: ["mchost.guru", "trae-api-sg.mchost.guru"]
    } } });
    expect(result.ok).toBe(false);
    const regional = result.domainConflicts.filter((message) => message.includes("cross-region"));
    expect(regional).toHaveLength(3);
    expect(regional.join(" ")).not.toContain("notmchost.guru");
  });

  it("checks same-host regional collisions and keyword conflicts with discovered domains", async () => {
    const global = { catalogSize: 100, entries: ["telemetry.example.com"], missingSince: {} };
    await writeFile(path.join(dir, "_discovery.json"), JSON.stringify({ global, cn: { ...global, entries: [] } }), "utf8");
    const result = await checkRouting({
      alpha: { scope: "cn", rules: { domain: ["api.example.org"], domainKeyword: ["telemetry"] } },
      beta: { rules: { domain: ["api.example.org"] } }
    });
    expect(result.ok).toBe(false);
    expect(result.domainConflicts).toHaveLength(2);
    expect(result.domainConflicts.join(" ")).toContain("global-discovered telemetry.example.com");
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
    expect(countRulesFromText(text)).toBe(9);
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
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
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
    expect(result.ok).toBe(false);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.oldCount).toBe(5);
    expect(result.failures[0]?.newCount).toBe(1);
    expect(result.failures[0]?.dropPct).toBeCloseTo(80, 0);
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
    expect(result.ok).toBe(true);
    expect(result.inspected).toEqual([]);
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

    expect(result.ok).toBe(false);
    expect(result.dangerousSuffixFailures).toHaveLength(1);
    expect(result.dangerousSuffixFailures[0]?.suffixes).toEqual(["google.com"]);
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

    expect(result.ok).toBe(true);
    expect(result.dangerousSuffixFailures).toEqual([]);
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
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual([]);
    expect(result.coverageFailures).toEqual([{ provider: "demo", missing: ["notexample.com", "192.0.2.1/32"] }]);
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
    expect(result.ok).toBe(true);
  });

  it("fails if a required provider file disappears", async () => {
    const result = await evaluateGuard({
      input: dir, threshold: 30, ref: "HEAD",
      requiredCoverage: { demo: { hosts: ["example.com"] } },
      getFileAtRef: async () => null
    });
    expect(result.ok).toBe(false);
    expect(result.coverageFailures).toEqual([{ provider: "demo", missing: ["provider file"] }]);
  });

  it("rejects invalid threshold", async () => {
    await expect(
      evaluateGuard({ input: dir, threshold: -1, ref: "HEAD", getFileAtRef: async () => null })
    ).rejects.toThrow(/Invalid threshold/);
  });
});

describe("check-readme", () => {
  let sourcesDir: string;
  let readmeFile: string;

  beforeEach(async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "check-readme-"));
    sourcesDir = path.join(root, "sources");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(sourcesDir));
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
    expect(result.ok).toBe(true);
    expect(result.sourceCount).toBe(2);
    expect(result.missingInReadme).toEqual([]);
    expect(result.staleInReadme).toEqual([]);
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
    expect(result.ok).toBe(false);
    expect(result.missingInReadme).toEqual(["ghost"]);
  });

  it("reports stale README entries no longer in sources", async () => {
    await writeFile(path.join(sourcesDir, "alpha.yaml"), "provider: alpha\nname: A\ngroups: [{name: Core, include: {domainSuffix: [a.com]}}]\n", "utf8");
    await writeFile(
      readmeFile,
      `<!-- provider-list:start -->\n\n- Alpha (\`alpha\`)\n- Removed (\`removed\`)\n\n<!-- provider-list:end -->\n\n- Surge\n`,
      "utf8"
    );

    const result = await checkReadme(sourcesDir, readmeFile);
    expect(result.ok).toBe(false);
    expect(result.staleInReadme).toEqual(["removed"]);
  });

  it("collectReadmeIds extracts ids only from the provider section", () => {
    const text = `# Heading\n\nintro mentioning (\`fake\`)\n\n<!-- provider-list:start -->\n\n- A (\`alpha\`)\n- B (\`beta-test\`)\n\n<!-- provider-list:end -->\n\n- Surge (\`surge\`)\n`;
    const ids = collectReadmeIds(text);
    expect([...ids].sort()).toEqual(["alpha", "beta-test"]);
  });
});

describe("check-metadata", () => {
  let sourcesDir: string;

  beforeEach(async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "check-metadata-"));
    sourcesDir = path.join(root, "sources");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(sourcesDir));
  });

  it("accepts valid categories and aliases", async () => {
    await writeFile(
      path.join(sourcesDir, "openai.yaml"),
      "provider: openai\nname: OpenAI\ncategories: [coding, model]\naliases: [chatgpt, codex]\ngroups: [{name: Core, include: {domainSuffix: [openai.com]}}]\n",
      "utf8"
    );

    const result = await checkMetadata(sourcesDir);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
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
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain('invalid scope "local"');
    expect(result.errors.join("\n")).not.toContain('invalid scope "cn"');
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
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).not.toContain("categories must contain at least one");
    expect(result.errors.join("\n")).toContain('invalid category "unknown"');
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
    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain('duplicate alias "same"');
    expect(result.errors.join("\n")).toContain('alias "same" is already used by provider "alpha"');
  });
});
