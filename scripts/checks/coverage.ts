import { isDomainCoveredBySuffix } from "../rules.js";
import type { RuleSet } from "../types.js";

export interface CoverageRequirement {
  hosts: string[];
  ipCidr?: string[];
}

// Keep these expectations independent of the sources that generate the rules.
export const criticalCoverage: Record<string, CoverageRequirement> = {
  openai: {
    hosts: ["api.openai.com", "chatgpt.com", "oaistatic.com", "oaiusercontent.com"],
    ipCidr: ["24.199.123.28/32", "64.23.132.171/32"]
  },
  anthropic: { hosts: ["api.anthropic.com", "claude.ai", "claudeusercontent.com"] },
  "google-ai": { hosts: ["gemini.google.com", "generativelanguage.googleapis.com", "aistudio.google.com"] },
  "x-ai": { hosts: ["api.x.ai", "grok.com", "grokusercontent.com", "spacexsi.com"] },
  copilot: { hosts: ["copilot.microsoft.com", "api.githubcopilot.com", "copilot-proxy.githubusercontent.com"] },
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
  // Broader networks and ASNs must not silently replace explicitly retained addresses.
  return [...missing, ...(required.ipCidr ?? []).filter((cidr) => !rules.ipCidr.includes(cidr))];
}
