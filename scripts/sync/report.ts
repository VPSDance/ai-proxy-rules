import { appendFileSync } from "node:fs";

export function reportSyncIssue(message: string, level: "warning" | "error" = "warning"): void {
  if (process.env.GITHUB_ACTIONS !== "true") {
    console.warn(`[${level}] ${message}`);
    return;
  }
  const line = message.replace(/[\r\n]+/g, " ");
  console.log(`::${level}::${line.replaceAll("%", "%25")}`);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    const text = line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    appendFileSync(summary, `- **Sync ${level}:** <code>${text}</code>\n`, "utf8");
  }
}
