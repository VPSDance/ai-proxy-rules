import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";

const execFileAsync = promisify(execFile);

export interface SingBoxRuleObject {
  domain?: string[];
  domain_suffix?: string[];
  domain_keyword?: string[];
  domain_regex?: string[];
  ip_cidr?: string[];
  process_name?: string[];
}

export interface SingBoxRuleSet {
  version: number;
  rules: SingBoxRuleObject[];
}

export interface MatchProbe {
  kind: string;
  query: string;
  expectMatch: boolean;
}

export interface ClientVerifyResult {
  ok: boolean;
  compiledCount: number;
  matchChecks: number;
  errors: string[];
}

const KNOWN_REGEX_PROBES: Record<string, string> = {
  "^chatgpt-async-webps-prod-\\S+-\\d+\\.webpubsub\\.azure\\.com$":
    "chatgpt-async-webps-prod-eastus-1.webpubsub.azure.com"
};

export function extractSingBoxSamples(ruleSet: SingBoxRuleSet): MatchProbe[] {
  const probes: MatchProbe[] = [];

  for (const rule of ruleSet.rules) {
    if (rule.domain?.[0]) {
      probes.push({ kind: "domain", query: rule.domain[0], expectMatch: true });
    }
    if (rule.domain_suffix?.[0]) {
      const suffix = rule.domain_suffix[0].replace(/^\./, "");
      probes.push({ kind: "domain_suffix", query: `probe.${suffix}`, expectMatch: true });
    }
    if (rule.domain_keyword?.[0]) {
      probes.push({
        kind: "domain_keyword",
        query: `probe-${rule.domain_keyword[0]}-probe.invalid`,
        expectMatch: true
      });
    }
    if (rule.domain_regex) {
      for (const pattern of rule.domain_regex) {
        const sample = KNOWN_REGEX_PROBES[pattern];
        if (sample) {
          probes.push({ kind: "domain_regex", query: sample, expectMatch: true });
        }
      }
    }
    if (rule.ip_cidr) {
      const ipv4 = rule.ip_cidr.find((cidr) => !cidr.includes(":"));
      const ipv6 = rule.ip_cidr.find((cidr) => cidr.includes(":"));
      if (ipv4) {
        probes.push({ kind: "ip_cidr(v4)", query: ipv4.split("/")[0]!, expectMatch: true });
      }
      if (ipv6) {
        probes.push({ kind: "ip_cidr(v6)", query: ipv6.split("/")[0]!, expectMatch: true });
      }
    }
  }

  probes.push({ kind: "negative-domain", query: "not-an-ai-domain.invalid", expectMatch: false });
  probes.push({ kind: "negative-ip", query: "198.51.100.1", expectMatch: false });
  return probes;
}

export function clashPayloadToInlineRules(payload: string[], target = "DIRECT"): string[] {
  return payload.map((raw) => {
    const line = raw.trim();
    if (line.endsWith(",no-resolve")) {
      return `${line.slice(0, -",no-resolve".length)},${target},no-resolve`;
    }
    return `${line},${target}`;
  });
}

export async function verifySingBox(options: {
  binary: string;
  rulesDir?: string;
  customDir?: string;
}): Promise<ClientVerifyResult> {
  const rulesDir = options.rulesDir ?? "rules";
  const singBoxDir = path.join(rulesDir, "sing-box");
  const errors: string[] = [];
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "verify-sing-box-"));

  try {
    const files = await listJsonFiles(singBoxDir);
    if (options.customDir) {
      const customSingBoxDir = path.join(options.customDir, "sing-box");
      files.push(...(await listJsonFiles(customSingBoxDir)));
    }

    if (files.length === 0) {
      return { ok: false, compiledCount: 0, matchChecks: 0, errors: ["No sing-box JSON files found."] };
    }

    // 1. Compile every rule-set JSON to binary .srs with real sing-box.
    const srsDir = path.join(tempDir, "srs");
    await mkdir(srsDir, { recursive: true });
    let compiledCount = 0;

    await runWithConcurrency(files, 8, async (filePath, index) => {
      const outPath = path.join(srsDir, `${index}-${path.basename(filePath, ".json")}.srs`);
      try {
        await execFileAsync(options.binary, ["rule-set", "compile", "--output", outPath, filePath], {
          timeout: 15_000
        });
        compiledCount++;
      } catch (error) {
        errors.push(`sing-box compile failed for ${toPosix(filePath)}: ${formatExecError(error)}`);
      }
    });

    // 2. Semantic OR/AND match verification on every rule-set with process_name + representative single-rule sets.
    const matchTargets: Array<{ filePath: string; parsed: SingBoxRuleSet }> = [];
    for (const filePath of files) {
      const parsed = JSON.parse(await readFile(filePath, "utf8")) as SingBoxRuleSet;
      const base = path.basename(filePath);
      const hasProcessName = parsed.rules.some((rule) => Array.isArray(rule.process_name) && rule.process_name.length > 0);
      if (hasProcessName || base === "cn.json" || base === "tools.json") {
        matchTargets.push({ filePath, parsed });
      }
    }

    let matchChecks = 0;
    const tasks: Array<{ filePath: string; probe: MatchProbe }> = [];
    for (const target of matchTargets) {
      for (const probe of extractSingBoxSamples(target.parsed)) {
        tasks.push({ filePath: target.filePath, probe });
      }
    }

    await runWithConcurrency(tasks, 8, async ({ filePath, probe }) => {
      try {
        const { stdout, stderr } = await execFileAsync(
          options.binary,
          ["rule-set", "match", filePath, probe.query],
          { timeout: 10_000 }
        );
        const output = `${stdout}\n${stderr}`;
        const matched = /\bmatch\s+rules\.\[\d+\]:/i.test(output);
        matchChecks++;
        if (matched !== probe.expectMatch) {
          errors.push(
            `sing-box match mismatch in ${toPosix(filePath)} [${probe.kind}] query=${probe.query}: expected match=${probe.expectMatch}, got ${matched}`
          );
        }
      } catch (error) {
        errors.push(
          `sing-box match errored on ${toPosix(filePath)} [${probe.kind}] query=${probe.query}: ${formatExecError(error)}`
        );
      }
    });

    // 3. Full sing-box config check loading aggregate rule-sets.
    const aggregateTags = ["global", "cn", "all"].filter((id) =>
      files.some((filePath) => path.resolve(filePath) === path.resolve(singBoxDir, `${id}.json`))
    );
    if (aggregateTags.length > 0) {
      const configPath = path.join(tempDir, "config.json");
      const config = {
        outbounds: [{ type: "direct", tag: "direct" }],
        route: {
          rule_set: aggregateTags.map((tag) => ({
            tag: `ai-${tag}`,
            type: "local",
            format: "source",
            path: path.resolve(singBoxDir, `${tag}.json`).replace(/\\/g, "/")
          })),
          rules: aggregateTags.map((tag) =>
            tag === "cn"
              ? { domain_suffix: ["extra.example.invalid"], rule_set: [`ai-${tag}`], outbound: "direct" }
              : { rule_set: [`ai-${tag}`], outbound: "direct" }
          )
        }
      };
      await writeFile(configPath, JSON.stringify(config, null, 2), "utf8");
      try {
        await execFileAsync(options.binary, ["check", "-c", configPath], { timeout: 15_000 });
      } catch (error) {
        errors.push(`sing-box check failed: ${formatExecError(error)}`);
      }
    }

    return {
      ok: errors.length === 0,
      compiledCount,
      matchChecks,
      errors
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

export async function verifyMihomo(options: {
  binary: string;
  rulesDir?: string;
  cacheDir?: string;
}): Promise<{ ok: boolean; ruleCount: number; errors: string[] }> {
  const rulesDir = options.rulesDir ?? "rules";
  const clashDir = path.resolve(rulesDir, "clash");
  const allPath = path.join(clashDir, "all.yaml");
  const parsed = parse(await readFile(allPath, "utf8")) as { payload?: unknown };

  if (!Array.isArray(parsed?.payload) || parsed.payload.length === 0) {
    return { ok: false, ruleCount: 0, errors: [`${toPosix(allPath)}: expected non-empty payload array`] };
  }

  const payload = parsed.payload.filter((item): item is string => typeof item === "string");
  const inlineRules = clashPayloadToInlineRules(payload, "DIRECT");
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "verify-mihomo-"));
  const workDir = options.cacheDir ? path.resolve(options.cacheDir) : tempDir;

  try {
    await mkdir(workDir, { recursive: true });

    const providerTags = ["global", "cn", "all"];
    const providersBlock = providerTags
      .map((tag) => {
        const providerPath = path.join(clashDir, `${tag}.yaml`).replace(/\\/g, "/");
        return [
          `  ai-${tag}:`,
          "    type: file",
          "    behavior: classical",
          "    format: yaml",
          `    path: ${JSON.stringify(providerPath)}`
        ].join("\n");
      })
      .join("\n");

    const configLines = [
      "geodata-mode: false",
      "geo-auto-update: false",
      "rule-providers:",
      providersBlock,
      "rules:",
      ...providerTags.map((tag) => `  - RULE-SET,ai-${tag},DIRECT`),
      ...inlineRules.map((rule) => `  - ${JSON.stringify(rule)}`),
      "  - MATCH,DIRECT",
      ""
    ];

    const configPath = path.join(tempDir, "config.yaml");
    await writeFile(configPath, configLines.join("\n"), "utf8");

    const safePaths = [clashDir, tempDir, workDir].join(path.delimiter);
    await execFileAsync(options.binary, ["-t", "-d", workDir, "-f", configPath], {
      timeout: 30_000,
      env: { ...process.env, SAFE_PATHS: safePaths }
    });

    return { ok: true, ruleCount: inlineRules.length, errors: [] };
  } catch (error) {
    return {
      ok: false,
      ruleCount: inlineRules.length,
      errors: [`mihomo -t failed: ${formatExecError(error)}`]
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

export async function verifyBinaryExecutable(binary: string, versionArg: string): Promise<string> {
  const { stdout, stderr } = await execFileAsync(binary, [versionArg], { timeout: 10_000 });
  return (stdout || stderr).trim().split(/\r?\n/)[0] ?? binary;
}

async function listJsonFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => path.join(dir, entry.name))
      .sort();
  } catch {
    return [];
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) {
        return;
      }
      await worker(items[index]!, index);
    }
  });
  await Promise.all(workers);
}

function formatExecError(error: unknown): string {
  if (error && typeof error === "object") {
    const err = error as { stderr?: string; stdout?: string; message?: string };
    const detail = (err.stderr || err.stdout || err.message || "").trim();
    if (detail) {
      return detail.split(/\r?\n/).slice(-4).join(" | ");
    }
  }
  return String(error);
}

function toPosix(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}
