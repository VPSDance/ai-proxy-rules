import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { loadAllProviders, providerToTarget } from "../scripts/data.ts";
import { render } from "../scripts/generators/index.ts";

it("keeps opt-in rules separate and their three client files in sync", async () => {
  const sources = await loadAllProviders("custom/sources");
  assert.deepEqual(sources.map(s => s.provider), ["ip-check", "tools"]);
  const aggregateLines = new Set<string>();
  for (const id of ["global", "cn", "all"]) {
    const text = await readFile(`rules/surge/${id}.list`, "utf8");
    for (const line of text.split(/\r?\n/)) aggregateLines.add(line);
  }
  for (const source of sources) {
    const target = providerToTarget(source);
    assert.ok(target.rules.domainSuffix.length > 0);
    for (const suffix of target.rules.domainSuffix) {
      assert.ok(!aggregateLines.has(`DOMAIN-SUFFIX,${suffix}`), suffix);
    }
    for (const format of ["surge", "egern", "sing-box"] as const) {
      const file = render(format, target);
      const path = `custom/${format}/${target.id}.${file.extension}`;
      assert.equal(await readFile(path, "utf8"), file.content, `Regenerate ${path} with pnpm generate:custom`);
    }
  }
});
