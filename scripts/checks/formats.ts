import { readdir, readFile } from "node:fs/promises";
import { isIPv4, isIPv6 } from "node:net";
import path from "node:path";
import { parse } from "yaml";
import { formats, type Format } from "../types.ts";

export interface FormatCheckOptions {
  rulesDir?: string;
  customDir?: string;
  customSourcesDir?: string;
}

export interface FormatCheckResult {
  ok: boolean;
  fileCount: number;
  errors: string[];
}

const FORMAT_EXTENSIONS: Record<Format, string> = {
  surge: ".list",
  surfboard: ".list",
  clash: ".yaml",
  "sing-box": ".json",
  "quantumult-x": ".list",
  loon: ".list",
  shadowrocket: ".list",
  stash: ".list",
  egern: ".yaml"
};

const SING_BOX_ADDRESS_KEYS = new Set([
  "domain",
  "domain_suffix",
  "domain_keyword",
  "domain_regex",
  "ip_cidr"
]);

const SING_BOX_ALLOWED_KEYS = new Set([...SING_BOX_ADDRESS_KEYS, "process_name"]);

const EGERN_ALLOWED_KEYS = new Set([
  "no_resolve",
  "domain_set",
  "domain_suffix_set",
  "domain_keyword_set",
  "domain_regex_set",
  "ip_cidr_set",
  "ip_cidr6_set",
  "asn_set"
]);

export async function checkFormats(options: FormatCheckOptions = {}): Promise<FormatCheckResult> {
  const rulesDir = options.rulesDir ?? "rules";
  const errors: string[] = [];
  let fileCount = 0;

  const formatFileIds = new Map<Format, Set<string>>();

  for (const format of formats) {
    const dir = path.join(rulesDir, format);
    const ext = FORMAT_EXTENSIONS[format];
    const entries = await listFiles(dir, ext);
    if (entries.length === 0) {
      errors.push(`${toPosix(dir)}: no ${ext} rule files found`);
      continue;
    }

    const ids = new Set<string>();
    for (const filePath of entries) {
      const id = path.basename(filePath, ext);
      ids.add(id);
      const content = await readFile(filePath, "utf8");
      errors.push(...validateFormatFile(format, id, content, toPosix(filePath)));
      fileCount++;
    }
    formatFileIds.set(format, ids);
  }

  // Ensure every format directory emits the exact same set of rule IDs.
  const baselineIds = formatFileIds.get(formats[0]);
  if (baselineIds) {
    for (const format of formats.slice(1)) {
      const ids = formatFileIds.get(format);
      if (!ids) {
        continue;
      }
      const missing = [...baselineIds].filter((id) => !ids.has(id)).sort();
      const extra = [...ids].filter((id) => !baselineIds.has(id)).sort();
      if (missing.length > 0) {
        errors.push(`${toPosix(path.join(rulesDir, format))}: missing file(s): ${missing.join(", ")}`);
      }
      if (extra.length > 0) {
        errors.push(`${toPosix(path.join(rulesDir, format))}: unexpected file(s): ${extra.join(", ")}`);
      }
    }
  }

  if (options.customDir && options.customSourcesDir) {
    const sourceFiles = await listFiles(options.customSourcesDir, ".yaml");
    const customIds = sourceFiles.map((file) => path.basename(file, ".yaml")).sort();
    for (const format of ["surge", "egern", "sing-box"] as const) {
      const ext = FORMAT_EXTENSIONS[format];
      for (const id of customIds) {
        const filePath = path.join(options.customDir, format, `${id}${ext}`);
        const content = await readFile(filePath, "utf8");
        errors.push(...validateFormatFile(format, id, content, toPosix(filePath)));
        fileCount++;
      }
    }
  }

  return {
    ok: errors.length === 0,
    fileCount,
    errors
  };
}

export function validateFormatFile(
  format: Format,
  id: string,
  content: string,
  label = `${format}/${id}${FORMAT_EXTENSIONS[format]}`
): string[] {
  switch (format) {
    case "sing-box":
      return validateSingBox(content, label);
    case "clash":
      return validateClash(content, label);
    case "egern":
      return validateEgern(content, label);
    case "quantumult-x":
      return validateQuantumultX(content, id, label);
    case "surfboard":
      return validateSurfboard(content, label);
    case "surge":
    case "loon":
    case "shadowrocket":
    case "stash":
      return validateClassicalList(content, label);
  }
}

function validateSingBox(content: string, label: string): string[] {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    return [`${label}: invalid JSON (${String(error)})`];
  }

  if (!isPlainObject(parsed)) {
    return [`${label}: root must be a JSON object`];
  }
  if (parsed.version !== 2) {
    errors.push(`${label}: expected version 2, got ${String(parsed.version)}`);
  }
  if (!Array.isArray(parsed.rules) || parsed.rules.length === 0) {
    return [...errors, `${label}: rules must be a non-empty array`];
  }

  let addressRuleCount = 0;
  let processRuleCount = 0;

  for (const [index, rule] of parsed.rules.entries()) {
    if (!isPlainObject(rule)) {
      errors.push(`${label}: rules[${index}] must be an object`);
      continue;
    }

    const keys = Object.keys(rule);
    if (keys.length === 0) {
      errors.push(`${label}: rules[${index}] must not be empty`);
      continue;
    }

    let hasAddress = false;
    let hasProcess = false;

    for (const key of keys) {
      if (!SING_BOX_ALLOWED_KEYS.has(key)) {
        errors.push(`${label}: rules[${index}] has unsupported key "${key}"`);
        continue;
      }
      if (SING_BOX_ADDRESS_KEYS.has(key)) {
        hasAddress = true;
      }
      if (key === "process_name") {
        hasProcess = true;
      }

      const values = rule[key];
      if (!Array.isArray(values) || values.length === 0) {
        errors.push(`${label}: rules[${index}].${key} must be a non-empty string array`);
        continue;
      }

      for (const value of values) {
        if (typeof value !== "string" || value.trim().length === 0) {
          errors.push(`${label}: rules[${index}].${key} contains invalid value ${JSON.stringify(value)}`);
          continue;
        }
        if (key === "domain_regex") {
          const regexError = validateRegex(value);
          if (regexError) {
            errors.push(`${label}: rules[${index}].domain_regex invalid pattern ${JSON.stringify(value)} (${regexError})`);
          }
        } else if (key === "ip_cidr" && !isValidCidr(value)) {
          errors.push(`${label}: rules[${index}].ip_cidr invalid CIDR ${JSON.stringify(value)}`);
        }
      }
    }

    if (hasAddress && hasProcess) {
      errors.push(`${label}: rules[${index}] mixes process_name with address fields (creates AND semantics)`);
    }
    if (hasAddress) {
      addressRuleCount++;
    }
    if (hasProcess) {
      processRuleCount++;
    }
  }

  if (addressRuleCount > 1) {
    errors.push(`${label}: destination address fields should be merged into a single rule object (found ${addressRuleCount})`);
  }
  if (processRuleCount > 1) {
    errors.push(`${label}: expected at most 1 process_name rule object (found ${processRuleCount})`);
  }

  return errors;
}

function validateClash(content: string, label: string): string[] {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = parse(content);
  } catch (error) {
    return [`${label}: invalid YAML (${String(error)})`];
  }

  if (!isPlainObject(parsed) || !Array.isArray(parsed.payload) || parsed.payload.length === 0) {
    return [`${label}: expected YAML object with non-empty payload array`];
  }

  for (const [index, entry] of parsed.payload.entries()) {
    if (typeof entry !== "string") {
      errors.push(`${label}: payload[${index}] must be a string`);
      continue;
    }
    const lineError = validateClassicalRuleLine(entry, { allowRegex: true, allowProcess: true, allowAsn: true, requireNoResolve: true });
    if (lineError) {
      errors.push(`${label}: payload[${index}] "${entry}" (${lineError})`);
    }
  }

  return errors;
}

function validateClassicalList(content: string, label: string): string[] {
  const errors: string[] = [];
  const lines = content.split(/\r?\n/);
  let ruleCount = 0;

  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    ruleCount++;
    const lineError = validateClassicalRuleLine(line, { allowRegex: false, allowProcess: true, allowAsn: true, requireNoResolve: true });
    if (lineError) {
      errors.push(`${label}:${index + 1} "${line}" (${lineError})`);
    }
  }

  if (ruleCount === 0) {
    errors.push(`${label}: file contains no rules`);
  }

  return errors;
}

function validateSurfboard(content: string, label: string): string[] {
  const errors: string[] = [];
  const lines = content.split(/\r?\n/);
  let ruleCount = 0;

  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    ruleCount++;
    const lineError = validateClassicalRuleLine(line, { allowRegex: false, allowProcess: false, allowAsn: false, requireNoResolve: false });
    if (lineError) {
      errors.push(`${label}:${index + 1} "${line}" (${lineError})`);
    }
  }

  if (ruleCount === 0) {
    errors.push(`${label}: file contains no rules`);
  }

  return errors;
}

function validateQuantumultX(content: string, expectedPolicy: string, label: string): string[] {
  const errors: string[] = [];
  const lines = content.split(/\r?\n/);
  let ruleCount = 0;

  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    ruleCount++;
    const parts = line.split(",");
    const type = parts[0];
    const value = parts[1];
    const policy = parts[2];
    const option = parts[3];

    if (!type || !value || !policy) {
      errors.push(`${label}:${index + 1} "${line}" (expected TYPE,VALUE,POLICY)`);
      continue;
    }
    if (policy !== expectedPolicy) {
      errors.push(`${label}:${index + 1} "${line}" (expected policy "${expectedPolicy}", got "${policy}")`);
      continue;
    }

    switch (type) {
      case "HOST":
      case "HOST-SUFFIX":
      case "HOST-KEYWORD":
        if (parts.length !== 3) {
          errors.push(`${label}:${index + 1} "${line}" (unexpected trailing fields)`);
        }
        break;
      case "IP-CIDR":
        if (parts.length !== 4 || option !== "no-resolve" || !isValidIpv4Cidr(value)) {
          errors.push(`${label}:${index + 1} "${line}" (expected valid IPv4 CIDR with ,no-resolve)`);
        }
        break;
      case "IP6-CIDR":
        if (parts.length !== 4 || option !== "no-resolve" || !isValidIpv6Cidr(value)) {
          errors.push(`${label}:${index + 1} "${line}" (expected valid IPv6 CIDR with ,no-resolve)`);
        }
        break;
      case "IP-ASN":
        if (parts.length !== 4 || option !== "no-resolve" || !isValidAsn(value)) {
          errors.push(`${label}:${index + 1} "${line}" (expected numeric ASN with ,no-resolve)`);
        }
        break;
      default:
        errors.push(`${label}:${index + 1} "${line}" (unsupported Quantumult X rule type "${type}")`);
    }
  }

  if (ruleCount === 0) {
    errors.push(`${label}: file contains no rules`);
  }

  return errors;
}

function validateEgern(content: string, label: string): string[] {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = parse(content);
  } catch (error) {
    return [`${label}: invalid YAML (${String(error)})`];
  }

  if (!isPlainObject(parsed)) {
    return [`${label}: expected YAML mapping`];
  }

  let hasAnyRule = false;
  let hasIpOrAsn = false;

  for (const [key, value] of Object.entries(parsed)) {
    if (!EGERN_ALLOWED_KEYS.has(key)) {
      errors.push(`${label}: unsupported key "${key}"`);
      continue;
    }
    if (key === "no_resolve") {
      if (value !== true) {
        errors.push(`${label}: no_resolve must be true when present`);
      }
      continue;
    }

    if (!Array.isArray(value) || value.length === 0) {
      errors.push(`${label}: ${key} must be a non-empty array`);
      continue;
    }
    hasAnyRule = true;
    if (key === "ip_cidr_set" || key === "ip_cidr6_set" || key === "asn_set") {
      hasIpOrAsn = true;
    }

    for (const item of value) {
      if (typeof item !== "string" || item.trim().length === 0) {
        errors.push(`${label}: ${key} contains invalid item ${JSON.stringify(item)}`);
        continue;
      }
      if (key === "domain_regex_set") {
        const regexError = validateRegex(item);
        if (regexError) {
          errors.push(`${label}: domain_regex_set invalid pattern ${JSON.stringify(item)} (${regexError})`);
        }
      } else if (key === "ip_cidr_set" && !isValidIpv4Cidr(item)) {
        errors.push(`${label}: ip_cidr_set invalid IPv4 CIDR ${JSON.stringify(item)}`);
      } else if (key === "ip_cidr6_set" && !isValidIpv6Cidr(item)) {
        errors.push(`${label}: ip_cidr6_set invalid IPv6 CIDR ${JSON.stringify(item)}`);
      } else if (key === "asn_set" && !/^AS[1-9]\d*$/.test(item)) {
        errors.push(`${label}: asn_set invalid ASN ${JSON.stringify(item)}`);
      }
    }
  }

  if (!hasAnyRule) {
    errors.push(`${label}: file contains no rule sets`);
  }
  if (hasIpOrAsn && parsed.no_resolve !== true) {
    errors.push(`${label}: expected no_resolve: true when IP/ASN rules are present`);
  }
  if (!hasIpOrAsn && parsed.no_resolve !== undefined) {
    errors.push(`${label}: unexpected no_resolve when no IP/ASN rules are present`);
  }

  return errors;
}

interface ClassicalRulePolicy {
  allowRegex: boolean;
  allowProcess: boolean;
  allowAsn: boolean;
  requireNoResolve: boolean;
}

function validateClassicalRuleLine(line: string, policy: ClassicalRulePolicy): string | null {
  const firstComma = line.indexOf(",");
  if (firstComma === -1) {
    return "missing comma separator";
  }

  const type = line.slice(0, firstComma);
  const rest = line.slice(firstComma + 1);
  if (!rest) {
    return "missing rule value";
  }

  switch (type) {
    case "DOMAIN":
    case "DOMAIN-SUFFIX":
    case "DOMAIN-KEYWORD":
      return rest.includes(",") ? "unexpected extra comma" : null;
    case "DOMAIN-REGEX":
      if (!policy.allowRegex) {
        return "DOMAIN-REGEX is not supported in this format";
      }
      return validateRegex(rest);
    case "PROCESS-NAME":
      if (!policy.allowProcess) {
        return "PROCESS-NAME is not supported in this format";
      }
      return rest.includes(",") ? "unexpected extra comma" : null;
    case "IP-CIDR":
      return validateClassicalIpLine(rest, isValidIpv4Cidr, policy.requireNoResolve);
    case "IP-CIDR6":
      return validateClassicalIpLine(rest, isValidIpv6Cidr, policy.requireNoResolve);
    case "IP-ASN":
      if (!policy.allowAsn) {
        return "IP-ASN is not supported in this format";
      }
      return validateClassicalIpLine(rest, isValidAsn, policy.requireNoResolve);
    default:
      return `unsupported rule type "${type}"`;
  }
}

function validateClassicalIpLine(
  rest: string,
  validator: (value: string) => boolean,
  requireNoResolve: boolean
): string | null {
  const parts = rest.split(",");
  const value = parts[0] ?? "";
  if (!validator(value)) {
    return `invalid value "${value}"`;
  }
  if (requireNoResolve) {
    return parts.length === 2 && parts[1] === "no-resolve" ? null : "expected trailing ,no-resolve";
  }
  return parts.length === 1 ? null : "unexpected trailing option";
}

export function isValidIpv4Cidr(value: string): boolean {
  const [ip, prefix, ...extra] = value.split("/");
  if (!ip || !prefix || extra.length > 0 || !isIPv4(ip) || !/^\d+$/.test(prefix)) {
    return false;
  }
  const bits = Number(prefix);
  return bits >= 0 && bits <= 32;
}

export function isValidIpv6Cidr(value: string): boolean {
  const [ip, prefix, ...extra] = value.split("/");
  if (!ip || !prefix || extra.length > 0 || !isIPv6(ip) || !/^\d+$/.test(prefix)) {
    return false;
  }
  const bits = Number(prefix);
  return bits >= 0 && bits <= 128;
}

export function isValidCidr(value: string): boolean {
  return isValidIpv4Cidr(value) || isValidIpv6Cidr(value);
}

function isValidAsn(value: string): boolean {
  return /^[1-9]\d*$/.test(value);
}

function validateRegex(pattern: string): string | null {
  try {
    new RegExp(pattern);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function listFiles(dir: string, extension: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => path.join(dir, entry.name))
    .sort();
}

function toPosix(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}
