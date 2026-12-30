#!/usr/bin/env node
import { Command } from "commander";
import { checkFormats } from "./checks/formats.ts";

interface CheckFormatsOptions {
  rules: string;
  custom: string;
  customSources: string;
}

const program = new Command();

program
  .name("check-formats")
  .description("Validate generated rule files across all client formats.")
  .option("-r, --rules <dir>", "generated rules directory", "rules")
  .option("--custom <dir>", "generated custom rules directory", "custom")
  .option("--custom-sources <dir>", "custom sources directory", "custom/sources")
  .action(async (options: CheckFormatsOptions) => {
    await run(options);
  });

await program.parseAsync();

async function run(options: CheckFormatsOptions): Promise<void> {
  const result = await checkFormats({
    rulesDir: options.rules,
    customDir: options.custom,
    customSourcesDir: options.customSources
  });
  const isGithubActions = process.env.GITHUB_ACTIONS === "true";

  if (!result.ok) {
    for (const message of result.errors) {
      if (isGithubActions) {
        console.log(`::error::${message}`);
      } else {
        console.error(`[check-formats] ${message}`);
      }
    }
    throw new Error(`Format check failed with ${result.errors.length} error(s).`);
  }

  console.log(`[check-formats] OK — ${result.fileCount} generated rule file(s) validated.`);
}
