import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractYamlPanel } from "../scripts/sync/html.ts";
import { buildProviderData } from "../scripts/sync/build.ts";
import {
  parseClassicalRules,
  parseDomainListCommunityRules,
  parseSourceRules
} from "../scripts/sync/parsers.ts";

describe("Net Coffee HTML extraction", () => {
  it("reads only YAML panel blocks in order, preserving indentation and decoded text", () => {
    const html = `
      <pre>unrelated</pre>
      <div class="tab-panel" data-panel="list"><pre>wrong format</pre></div>
      <div class="other-tab-panel" data-panel="yaml"><pre>wrong panel</pre></div>
      <section data-panel="yaml" class="active tab-panel">
        <div><pre><code>payload:</code></pre></div>
        <pre>  - <span>DOMAIN</span>,example.org <!-- ignored --># A &amp; B</pre>
      </section>`;
    assert.equal(extractYamlPanel(html), "payload:\n  - DOMAIN,example.org # A & B");
  });

  it("rejects a missing YAML block so the sync can retry and use its cache", () => {
    assert.throws(() => extractYamlPanel('<div class="tab-panel" data-panel="yaml"></div><pre>other</pre>'), /matched no nodes/);
  });
});

describe("source sync parsers", () => {
  it("parses classical rules and ignores policy options", () => {
    const parsed = parseClassicalRules(`
      DOMAIN-SUFFIX,openai.com,AI
      PROCESS-NAME,ChatGPT.exe,AI
      IP-CIDR,24.199.123.28/32,AI,no-resolve
      IP-ASN,AS401518,no-resolve
    `);

    assert.deepEqual(parsed.domainSuffix, ["openai.com"]);
    assert.deepEqual(parsed.processName, ["ChatGPT.exe"]);
    assert.deepEqual(parsed.ipCidr, ["24.199.123.28/32"]);
    assert.deepEqual(parsed.asn, [401518]);
  });

  it("parses clash yaml payload rules", async () => {
    const parsed = await parseSourceRules(
      `
payload:
  - DOMAIN,browser-intake-datadoghq.com
  - DOMAIN-KEYWORD,openai
  - IP-ASN,20473
`,
      "clash-yaml"
    );

    assert.deepEqual(parsed.domain, ["browser-intake-datadoghq.com"]);
    assert.deepEqual(parsed.domainKeyword, ["openai"]);
    assert.deepEqual(parsed.asn, [20473]);
  });

  it("parses domain-list-community rules with include recursion", async () => {
    const parsed = await parseDomainListCommunityRules(
      `
include:child
full:api.example.com
keyword:openai
chat.example.com
regexp:^chatgpt-async-webps-prod-\\S+\\.example\\.com$
`,
      {
        sourceUrl: "https://raw.githubusercontent.com/v2fly/domain-list-community/master/data/openai",
        fetchText: async (url) => {
          assert.equal(url, "https://raw.githubusercontent.com/v2fly/domain-list-community/master/data/child");
          return `
githubcopilot.com
full:copilot.microsoft.com
`;
        }
      }
    );

    assert.deepEqual(parsed.domain, ["api.example.com", "copilot.microsoft.com"]);
    assert.deepEqual(parsed.domainKeyword, ["openai"]);
    assert.deepEqual(parsed.domainSuffix, ["chat.example.com", "githubcopilot.com"]);
    assert.deepEqual(parsed.domainRegex, [
      "^chatgpt-async-webps-prod-\\S+\\.example\\.com$"
    ]);
  });

  it("skips include directives when followIncludes is false", async () => {
    const parsed = await parseDomainListCommunityRules(
      `
include:facebook
include:instagram

llama.com
meta.ai
meta.com
`,
      {
        sourceUrl: "https://raw.githubusercontent.com/v2fly/domain-list-community/master/data/meta",
        followIncludes: false,
        fetchText: async () => {
          throw new Error("fetchText must not be called when followIncludes is false");
        }
      }
    );

    assert.deepEqual(parsed.domainSuffix, ["llama.com", "meta.ai", "meta.com"]);
  });

  it("ignores inline comments before parsing domain-list-community entries", async () => {
    const parsed = await parseDomainListCommunityRules(
      `
antspace.dev # https://github.com/AprilNEA/reverse-engineering-claude-code-antspace
full:api.example.com#comment
keep.example.com @!cn # @ads https://example.com
blocked.example.com @ads # @!cn
regexp:^api\\.example\\.com$ # source: https://example.com
# comment only
`
    );

    assert.deepEqual(parsed.domain, ["api.example.com"]);
    assert.deepEqual(parsed.domainSuffix, ["antspace.dev", "keep.example.com"]);
    assert.deepEqual(parsed.domainRegex, ["^api\\.example\\.com$"]);
  });

  it("ignores comments in include directives and included entries", async () => {
    const parsed = await parseDomainListCommunityRules(
      "include:child # source: https://example.com",
      {
        sourceUrl: "https://example.com/data/anthropic",
        fetchText: async (url) => {
          assert.equal(url, "https://example.com/data/child");
          return "child.example.com # source";
        }
      }
    );

    assert.deepEqual(parsed.domainSuffix, ["child.example.com"]);
  });

  it("keeps only untagged or @!cn domain-list-community entries", async () => {
    const parsed = await parseDomainListCommunityRules(
      `
ads.example.com @ads
cn-only.example.com @cn
unknown.example.com @geosite
keep.example.com @!cn
plain.example.com
full:exact.example.com @ads
`
    );

    assert.deepEqual(parsed.domainSuffix, ["keep.example.com", "plain.example.com"]);
    assert.deepEqual(parsed.domain, []);
  });
});

describe("buildProviderData", () => {
  it("routes exact provider telemetry without importing broad, ad-only or excluded rules", async () => {
    const upstream = [
      "full:reports.example.org @telemetry",
      "full:errors.example.org @ads @telemetry",
      "full:monitor.example.org @telemetry @!cn",
      "full:blocked.example.org @telemetry",
      "full:ads.example.org @ads",
      "full:other.example.org @telemetry @unknown",
      "full:regional.example.org @cn @telemetry",
      "shared.org @telemetry",
      "keyword:tracker @telemetry",
      "regexp:.* @telemetry"
    ].join("\n");
    const data = await buildProviderData({
      provider: "demo", name: "Demo",
      sources: [{ name: "service", type: "remote-text", parser: "domain-list-community", url: "https://example.org/data/demo" }],
      groups: [{ name: "Service", fromSource: true }],
      patch: { remove: { domain: ["blocked.example.org"] } }
    }, ".", { fetcher: async (url) => url.endsWith("/demo") ? "include:child" : upstream });
    assert.deepEqual(data.groups[0]?.rules, {
      domain: ["errors.example.org", "monitor.example.org", "reports.example.org"]
    });
    // The very same entries must stay out of unassigned category discovery.
    assert.deepEqual((await parseDomainListCommunityRules(upstream)).domain, []);
  });

  it("removes patch.remove entries from explicit includes and source rules", async () => {
    const data = await buildProviderData(
      {
        provider: "demo",
        name: "Demo",
        sources: [],
        groups: [
          {
            name: "Core",
            include: {
              domain: [],
              domainSuffix: ["keep.example.com", "drop.example.com"],
              domainKeyword: [],
              domainRegex: [],
              ipCidr: [],
              ipCidr6: [],
              asn: []
            },
            fromSource: false
          }
        ],
        patch: {
          remove: {
            domain: [],
            domainSuffix: ["drop.example.com"],
            domainKeyword: [],
            domainRegex: [],
            ipCidr: [],
            ipCidr6: [],
            asn: []
          }
        }
      },
      "."
    );

    assert.equal(data.groups.length, 1);
    assert.deepEqual(data.groups[0]?.rules.domainSuffix, ["keep.example.com"]);
  });

  it("removes patch.remove entries that come only from upstream sources", async () => {
    const data = await buildProviderData(
      {
        provider: "demo",
        name: "Demo",
        sources: [],
        groups: [
          {
            name: "Core",
            include: {
              domain: [],
              domainSuffix: ["alpha.example.com", "noisy.example.com", "beta.example.com"],
              domainKeyword: [],
              domainRegex: [],
              ipCidr: [],
              ipCidr6: [],
              asn: []
            },
            fromSource: false
          }
        ],
        patch: {
          remove: {
            domain: [],
            domainSuffix: ["noisy.example.com"],
            domainKeyword: [],
            domainRegex: [],
            ipCidr: [],
            ipCidr6: [],
            asn: []
          }
        }
      },
      "."
    );

    assert.deepEqual(data.groups[0]?.rules.domainSuffix, [
      "alpha.example.com",
      "beta.example.com"
    ]);
    assert.ok(!data.groups[0]?.rules.domainSuffix?.includes("noisy.example.com"));
  });
});
