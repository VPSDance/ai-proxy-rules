export const formats = [
  "surge",
  "surfboard",
  "clash",
  "sing-box",
  "quantumult-x",
  "loon",
  "shadowrocket",
  "stash",
  "egern"
] as const;

export type Format = (typeof formats)[number];

export interface RuleSet {
  domain: string[];
  domainSuffix: string[];
  domainKeyword: string[];
  domainRegex: string[];
  processName: string[];
  ipCidr: string[];
  ipCidr6: string[];
  asn: number[];
}

export interface RuleGroup {
  name: string;
  rules: RuleSet;
}

export interface ProviderSource {
  provider: string;
  name: string;
  description?: string;
  scope?: ProviderScope;
  categories?: ProviderCategory[];
  aliases?: string[];
  allowDangerousDomainSuffix?: string[];
  groups: RuleGroup[];
  rules: RuleSet;
}

export interface RenderTarget {
  id: string;
  name: string;
  description?: string;
  category?: ProviderCategory;
  groups: RuleGroup[];
  rules: RuleSet;
}

export interface RenderedFile {
  format: Format;
  extension: "list" | "yaml" | "json";
  content: string;
}

export const providerCategories = [
  "coding",
  "model",
  "media"
] as const;

export type ProviderCategory = (typeof providerCategories)[number];

export const providerScopes = ["global", "cn"] as const;

export type ProviderScope = (typeof providerScopes)[number];
