#!/usr/bin/env node
import { Command } from "commander";
import { evaluateGuard } from "./checks/guard.js";
import { criticalCoverage } from "./checks/coverage.js";
import { reportSyncIssue } from "./sync/report.js";

interface GuardOptions {
  input: string;
  threshold: string;
  ref: string;
}

const program = new Command();

program
  .name("guard-provider-data")
  .description("Check critical coverage, domain conflicts, broad suffixes and unexpected rule count drops.")
  .option("-i, --input <dir>", "provider data directory", "data/providers")
  .option("-t, --threshold <pct>", "fail when a provider loses more than this percent of rules", "30")
  .option("-r, --ref <ref>", "git ref to compare against", "HEAD")
  .action(async (options: GuardOptions) => {
    await guard(options);
  });

await program.parseAsync();

async function guard(options: GuardOptions): Promise<void> {
  const isGithubActions = process.env.GITHUB_ACTIONS === "true";
  const result = await evaluateGuard({
    input: options.input,
    requiredCoverage: criticalCoverage,
    threshold: Number.parseFloat(options.threshold),
    ref: options.ref
  });

  for (const entry of result.inspected) {
    const delta = entry.newCount - entry.oldCount;
    const sign = delta >= 0 ? "+" : "";
    console.log(`[guard] ${entry.relPath}: ${entry.oldCount} → ${entry.newCount} (${sign}${delta})`);
  }

  for (const fail of result.failures) {
    const message = `${fail.relPath}: ${fail.oldCount} → ${fail.newCount} rules (-${fail.dropPct.toFixed(1)}%, threshold ${options.threshold}%)`;
    if (isGithubActions) {
      console.log(`::error::Guard failed for ${message}`);
    } else {
      console.error(`[guard] ${message}`);
    }
  }

  for (const fail of result.dangerousSuffixFailures) {
    const message = `${fail.relPath}: ${fail.provider} includes dangerous broad domain suffix(es): ${fail.suffixes.join(", ")}`;
    if (isGithubActions) {
      console.log(`::error::${message}`);
    } else {
      console.error(`[guard] ${message}`);
    }
  }

  for (const { provider, missing } of result.coverageFailures) {
    const message = `${provider}: missing required coverage: ${missing.join(", ")}`;
    if (isGithubActions) {
      console.log(`::error::${message}`);
    } else {
      console.error(`[guard] ${message}`);
    }
  }

  for (const overlap of result.domainOverlaps) {
    console.log(`[guard] Shared coverage: ${overlap}`);
  }

  for (const conflict of result.domainConflicts) {
    reportSyncIssue(`[guard] ${conflict}`, "error");
  }

  if (!result.ok) {
    throw new Error(
      `Guard failed: ${result.failures.length} count drops, ${result.dangerousSuffixFailures.length} broad suffix violations, ` +
      `${result.coverageFailures.length} providers missing critical coverage, ${result.domainConflicts.length} domain conflicts.`
    );
  }
}
