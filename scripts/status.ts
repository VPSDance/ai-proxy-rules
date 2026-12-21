#!/usr/bin/env node
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { parse } from "yaml";
import { countRulesFromText } from "./checks/guard.js";
import { cacheAgeDays, FetchCache, STALE_CACHE_DAYS } from "./sync/cache.js";
import { readDiscovery, type Discovery } from "./sync/discovery.js";

interface StatusOptions {
  sources: string;
  providers: string;
  cache: string;
  output: string;
}

const program = new Command();

program
  .name("generate-status")
  .description("Write STATUS.md summarizing per-provider rule counts and source freshness.")
  .option("-s, --sources <dir>", "provider source directory", "data/sources")
  .option("-p, --providers <dir>", "provider data directory", "data/providers")
  .option("-c, --cache <dir>", "cache directory", "data/cache")
  .option("-o, --output <file>", "output markdown file", "STATUS.md")
  .action(async (options: StatusOptions) => {
    await run(options);
  });

await program.parseAsync();

interface SourceEntry {
  name: string;
  url?: string;
  lastFetched?: string;
  staleFlag: boolean;
}

interface Row {
  id: string;
  name: string;
  scope: string;
  categories: string[];
  aliases: string[];
  rules: number;
  sources: SourceEntry[];
}

async function run(options: StatusOptions): Promise<void> {
  const rows: Row[] = [];
  const cache = new FetchCache(options.cache);

  const entries = await readdir(options.sources, { withFileTypes: true });
  const sourceFiles = entries
    .filter((entry) => entry.isFile() && /\.ya?ml$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  for (const fileName of sourceFiles) {
    const sourcePath = path.join(options.sources, fileName);
    const sourceParsed = parse(await readFile(sourcePath, "utf8")) as {
      provider?: string;
      name?: string;
      scope?: string;
      categories?: string[];
      aliases?: string[];
      sources?: Array<{ name?: string; url?: string; type?: string; selector?: string }>;
    };
    const id = sourceParsed.provider ?? fileName.replace(/\.ya?ml$/i, "");
    const name = sourceParsed.name ?? id;
    const scope = sourceParsed.scope ?? "global";
    const categories = sourceParsed.categories ?? [];
    const aliases = sourceParsed.aliases ?? [];

    const providerPath = path.join(options.providers, `${id}.yaml`);
    const providerRaw = await readFile(providerPath, "utf8").catch(() => null);
    const rules = providerRaw ? countRulesFromText(providerRaw) : 0;

    const sourceEntries: SourceEntry[] = [];
    for (const source of sourceParsed.sources ?? []) {
      const cacheKey = source.url
        ? source.type === "remote-html"
          ? `html-extract:${source.url}#${source.selector ?? ""}`
          : source.url
        : undefined;
      const entry: SourceEntry = { name: source.name ?? "?", url: source.url, staleFlag: false };
      if (cacheKey) {
        const fetchedAt = await cache.lastFetched(cacheKey);
        if (fetchedAt) {
          entry.lastFetched = fetchedAt.slice(0, 10);
          entry.staleFlag = cacheAgeDays(fetchedAt) > STALE_CACHE_DAYS;
        }
      }
      sourceEntries.push(entry);
    }

    rows.push({ id, name, scope, categories, aliases, rules, sources: sourceEntries });
  }

  const discovery = await readDiscovery(options.providers);
  await writeFile(options.output, renderMarkdown(rows, discovery), "utf8");
  console.log(`[status] wrote ${options.output} (${rows.length} providers)`);
}

function renderMarkdown(rows: Row[], discovery?: Discovery): string {
  const totalRules = rows.reduce((sum, row) => sum + row.rules, 0);
  const lines: string[] = [];
  lines.push("# STATUS");
  lines.push("");
  lines.push(`Last generated: ${new Date().toISOString().slice(0, 10)}`);
  lines.push(`Providers: ${rows.length} · Provider rules: ${totalRules}`);
  if (discovery) {
    const { global, cn } = discovery;
    lines.push("");
    lines.push(`[Additional auto-discovered rules](data/providers/_discovery.json): ${global.entries.length} global · ${cn.entries.length} cn`);
  }
  lines.push("");
  lines.push("| Provider | ID | Scope | Categories | Aliases | Rules | Sources |");
  lines.push("|---|---|---|---|---|---:|---|");
  for (const row of rows) {
    const categories = row.categories.length > 0 ? row.categories.join(", ") : "-";
    const aliases = row.aliases.length > 0 ? row.aliases.join(", ") : "-";
    const sources = row.sources.length === 0
      ? "_handwritten_"
      : row.sources
          .map((source) => {
            const parts: string[] = [source.name];
            if (source.lastFetched) {
              parts.push(`fetched ${source.lastFetched}`);
            } else if (source.url) {
              parts.push("fetch date unknown");
            }
            if (source.staleFlag) {
              parts.push("⚠️ stale");
            }
            return parts.join(", ");
          })
          .join("; ");
    lines.push(`| ${row.name} | \`${row.id}\` | ${row.scope} | ${categories} | ${aliases} | ${row.rules} | ${sources} |`);
  }
  lines.push("");
  return lines.join("\n");
}
