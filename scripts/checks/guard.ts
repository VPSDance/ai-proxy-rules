import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { parseProvider } from "../data.js";
import { applyDiscovery, readDiscovery } from "../sync/discovery.js";
import type { ProviderSource } from "../types.js";
import { dangerousDomainSuffixes, findDomainConflicts } from "./conflicts.js";
import { missingCoverage, type CoverageRequirement } from "./coverage.js";

const exec = promisify(execFile);

export interface GuardResult {
  ok: boolean;
  domainConflicts: string[];
  domainOverlaps: string[];
  failures: GuardEntry[];
  dangerousSuffixFailures: DangerousSuffixFailure[];
  coverageFailures: Array<{ provider: string; missing: string[] }>;
  inspected: GuardEntry[];
}

export interface GuardEntry {
  relPath: string;
  oldCount: number;
  newCount: number;
  dropPct: number;
}

export interface GuardParams {
  input: string;
  threshold: number;
  ref: string;
  requiredCoverage?: Record<string, CoverageRequirement>;
  getFileAtRef?: (ref: string, relPath: string) => Promise<string | null>;
}

export interface DangerousSuffixFailure {
  relPath: string;
  provider: string;
  suffixes: string[];
}

export async function evaluateGuard(params: GuardParams): Promise<GuardResult> {
  if (!Number.isFinite(params.threshold) || params.threshold <= 0 || params.threshold >= 100) {
    throw new Error(`Invalid threshold: ${params.threshold}`);
  }

  const fetchAtRef = params.getFileAtRef ?? defaultGetFileAtRef;
  const entries = await readdir(params.input, { withFileTypes: true });
  const yamlFiles = entries
    .filter((entry) => entry.isFile() && /\.ya?ml$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  const failures: GuardEntry[] = [];
  const dangerousSuffixFailures: DangerousSuffixFailure[] = [];
  const inspected: GuardEntry[] = [];
  const coverageFailures: GuardResult["coverageFailures"] = [];
  const unchecked = new Map(Object.entries(params.requiredCoverage ?? {}));
  const providers: ProviderSource[] = [];

  for (const fileName of yamlFiles) {
    const relPath = path.join(params.input, fileName).replace(/\\/g, "/");
    const raw = await readFile(relPath, "utf8");
    const id = path.parse(fileName).name;
    const current = parseProvider(raw, relPath);
    const { provider, rules } = current;
    if (provider !== id) throw new Error(`Provider ID mismatch in ${relPath}: ${provider}`);
    providers.push(current);
    const required = unchecked.get(id);
    if (required) {
      const missing = missingCoverage(required, rules);
      if (missing.length) coverageFailures.push({ provider, missing });
      unchecked.delete(id);
    }
    const allowed = new Set(current.allowDangerousDomainSuffix?.map(normalizeDomain));
    const suffixes = rules.domainSuffix.map(normalizeDomain).filter((s) => dangerousDomainSuffixes.has(s) && !allowed.has(s));
    if (suffixes.length) {
      dangerousSuffixFailures.push({ relPath, provider, suffixes });
    }

    const newCount = countRulesFromText(raw);
    const oldRaw = await fetchAtRef(params.ref, relPath);

    if (oldRaw === null) {
      continue;
    }

    const oldCount = countRulesFromText(oldRaw);
    if (oldCount === 0) {
      continue;
    }

    const dropPct = ((oldCount - newCount) / oldCount) * 100;
    const entry: GuardEntry = { relPath, oldCount, newCount, dropPct };
    inspected.push(entry);

    if (dropPct > params.threshold) {
      failures.push(entry);
    }
  }

  for (const provider of unchecked.keys()) {
    coverageFailures.push({ provider, missing: ["provider file"] });
  }

  const snapshot = await readDiscovery(params.input);
  const extras = snapshot ? applyDiscovery(providers, snapshot) : [];
  const { domainConflicts, domainOverlaps } = findDomainConflicts([...providers, ...extras]);
  return {
    ok: !failures.length && !dangerousSuffixFailures.length && !coverageFailures.length && !domainConflicts.length,
    domainConflicts,
    domainOverlaps,
    coverageFailures,
    failures,
    dangerousSuffixFailures,
    inspected
  };
}

async function defaultGetFileAtRef(ref: string, relPath: string): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["show", `${ref}:${relPath}`], { maxBuffer: 10 * 1024 * 1024 });
    return stdout;
  } catch {
    return null;
  }
}

export function countRulesFromText(text: string): number {
  const parsed = parse(text) as
    | {
        groups?: Array<{
          rules?: {
            domain?: unknown[];
            domainSuffix?: unknown[];
            domainKeyword?: unknown[];
            domainRegex?: unknown[];
            processName?: unknown[];
            ipCidr?: unknown[];
            ipCidr6?: unknown[];
            asn?: unknown[];
          };
        }>;
      }
    | null
    | undefined;

  if (!parsed?.groups) {
    return 0;
  }

  let count = 0;
  for (const group of parsed.groups) {
    const rules = group.rules ?? {};
    count += rules.domain?.length ?? 0;
    count += rules.domainSuffix?.length ?? 0;
    count += rules.domainKeyword?.length ?? 0;
    count += rules.domainRegex?.length ?? 0;
    count += rules.processName?.length ?? 0;
    count += rules.ipCidr?.length ?? 0;
    count += rules.ipCidr6?.length ?? 0;
    count += rules.asn?.length ?? 0;
  }
  return count;
}

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^\.+/, "");
}
