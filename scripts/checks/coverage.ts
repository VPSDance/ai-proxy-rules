import { isDomainCoveredBySuffix } from "../rules.js";
import type { RuleSet } from "../types.js";

export interface CoverageRequirement {
  hosts: string[];
  exactHosts?: string[];
  domainKeyword?: string[];
  ipCidr?: string[];
}

// Keep these expectations independent of the sources that generate the rules.
export const criticalCoverage: Record<string, CoverageRequirement> = {
  openai: {
    hosts: ["api.openai.com", "chatgpt.com", "oaistatic.com", "oaiusercontent.com"],
    exactHosts: [
      "browser-intake-datadoghq.com", "rum.browser-intake-datadoghq.com",
      "o207216.ingest.sentry.io", "o207216.ingest.us.sentry.io",
      "o33249.ingest.sentry.io", "o33249.ingest.us.sentry.io"
    ],
    ipCidr: ["24.199.123.28/32", "64.23.132.171/32"]
  },
  anthropic: {
    hosts: ["api.anthropic.com", "claude.ai", "claudeusercontent.com"],
    domainKeyword: ["datadog", "sentry"]
  },
  "bytedance-ai": { hosts: ["trae.ai", "trae-api-sg.mchost.guru"] },
  "bytedance-ai-cn": { hosts: ["trae.cn", "mchost.guru"] },
  "google-ai": { hosts: ["gemini.google.com", "generativelanguage.googleapis.com", "aistudio.google.com"] },
  "x-ai": { hosts: ["api.x.ai", "grok.com", "grokusercontent.com", "spacexsi.com"] },
  copilot: {
    hosts: ["copilot.microsoft.com", "api.githubcopilot.com", "copilot-proxy.githubusercontent.com"],
    exactHosts: ["copilot-telemetry.githubusercontent.com", "copilot-telemetry-service.githubusercontent.com"]
  },
  cursor: { hosts: ["cursor.com", "cursor.sh", "cursorapi.com"] },
  deepseek: { hosts: ["api.deepseek.com"] },
  "moonshot-ai": { hosts: ["api.kimi.ai", "api.moonshot.cn"] },
  minimax: { hosts: ["api.minimax.io", "api.minimaxi.com"] },
  iflytek: { hosts: ["maas-coding-api.cn-huabei-1.xf-yun.com", "maas-token-api.cn-huabei-1.xf-yun.com"] }
};

export function missingCoverage(required: CoverageRequirement, rules: RuleSet): string[] {
  const missing = required.hosts.filter((host) =>
    !rules.domain.includes(host) && !rules.domainSuffix.some((suffix) => isDomainCoveredBySuffix(host, suffix))
  );
  // Shared telemetry platforms must not replace service-specific hosts with a broad suffix.
  for (const host of required.exactHosts ?? []) {
    if (!rules.domain.includes(host)) missing.push("DOMAIN," + host);
  }
  // A finite list of known hosts cannot replace a compatibility keyword.
  for (const keyword of required.domainKeyword ?? []) {
    if (!rules.domainKeyword.includes(keyword)) missing.push("DOMAIN-KEYWORD," + keyword);
  }
  // Broader networks and ASNs must not silently replace explicitly retained addresses.
  return [...missing, ...(required.ipCidr ?? []).filter((cidr) => !rules.ipCidr.includes(cidr))];
}
