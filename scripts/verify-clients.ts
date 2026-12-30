#!/usr/bin/env node
import { Command } from "commander";
import { verifyBinaryExecutable, verifyMihomo, verifySingBox } from "./checks/clients.ts";

interface VerifyClientsOptions {
  client: string;
  singBox?: string;
  mihomo?: string;
  rules: string;
  custom: string;
  cacheDir?: string;
}

const program = new Command();

program
  .name("verify-clients")
  .description("Verify generated rule sets using real sing-box and mihomo CLI binaries.")
  .option("--client <names>", "comma-separated clients to verify (sing-box,mihomo or all)", "all")
  .option("--sing-box <path>", "path to sing-box binary (defaults to SING_BOX_BIN or PATH)")
  .option("--mihomo <path>", "path to mihomo binary (defaults to MIHOMO_BIN or PATH)")
  .option("-r, --rules <dir>", "generated rules directory", "rules")
  .option("--custom <dir>", "generated custom rules directory", "custom")
  .option("--cache-dir <dir>", "optional cache directory for mihomo geodata (e.g. ASN.mmdb)")
  .action(async (options: VerifyClientsOptions) => {
    await run(options);
  });

await program.parseAsync();

async function run(options: VerifyClientsOptions): Promise<void> {
  const selected = new Set(
    options.client
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
  const runAll = selected.has("all");
  const runSingBox = runAll || selected.has("sing-box");
  const runMihomo = runAll || selected.has("mihomo");

  if (!runSingBox && !runMihomo) {
    throw new Error(`No supported clients selected: ${options.client}`);
  }

  const isGithubActions = process.env.GITHUB_ACTIONS === "true";
  const allErrors: string[] = [];

  if (runSingBox) {
    const singBoxBin = options.singBox || process.env.SING_BOX_BIN || "sing-box";
    const version = await verifyBinaryExecutable(singBoxBin, "version");
    const result = await verifySingBox({
      binary: singBoxBin,
      rulesDir: options.rules,
      customDir: options.custom
    });
    if (!result.ok) {
      allErrors.push(...result.errors);
    } else {
      console.log(
        `[verify-clients] sing-box OK (${version}) — ${result.compiledCount} compiled, ${result.matchChecks} match checks passed.`
      );
    }
  }

  if (runMihomo) {
    const mihomoBin = options.mihomo || process.env.MIHOMO_BIN || "mihomo";
    const version = await verifyBinaryExecutable(mihomoBin, "-v");
    const result = await verifyMihomo({
      binary: mihomoBin,
      rulesDir: options.rules,
      cacheDir: options.cacheDir
    });
    if (!result.ok) {
      allErrors.push(...result.errors);
    } else {
      console.log(
        `[verify-clients] mihomo OK (${version}) — ${result.ruleCount} inline rules + providers validated.`
      );
    }
  }

  if (allErrors.length > 0) {
    for (const message of allErrors) {
      if (isGithubActions) {
        console.log(`::error::${message}`);
      } else {
        console.error(`[verify-clients] ${message}`);
      }
    }
    throw new Error(`Client verification failed with ${allErrors.length} error(s).`);
  }
}
