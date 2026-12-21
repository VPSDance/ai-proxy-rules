import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const exec = promisify(execFile);

it("only updates selected provider files when generating multiple providers", async () => {
  const output = await mkdtemp(path.join(os.tmpdir(), "ai-rules-cli-"));
  const clash = path.join(output, "clash");
  const generate = (...args: string[]) => exec(process.execPath, [
    "--import", "tsx", "scripts/cli.ts", "generate", "--output", output, "--format", "clash", ...args
  ]);
  try {
    await generate();
    const protectedFiles = ["all", "cn", "global", "model", "cn-model", "global-model", "cursor"];
    for (const id of protectedFiles) {
      await writeFile(path.join(clash, id + ".yaml"), "existing", "utf8");
    }
    for (const id of ["openai", "anthropic"]) {
      await rm(path.join(clash, id + ".yaml"));
    }
    await generate("--provider", "openai,anthropic");
    expect(await readdir(clash)).toEqual(expect.arrayContaining(["openai.yaml", "anthropic.yaml"]));
    for (const id of protectedFiles) {
      expect(await readFile(path.join(clash, id + ".yaml"), "utf8")).toBe("existing");
    }
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}, 15000);
