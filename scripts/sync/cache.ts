import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export interface CacheWarning {
  url: string;
  reason: string;
  cachedAt?: string;
}

export interface StaleCacheWarning {
  url: string;
  ageDays: number;
}

export const STALE_CACHE_DAYS = 30;

export function cacheAgeDays(fetchedAt: string): number {
  return (Date.now() - Date.parse(fetchedAt)) / 86_400_000;
}

export class FetchCache {
  private warnings: CacheWarning[] = [];
  private staleWarnings: StaleCacheWarning[] = [];
  private indexCache?: Promise<Record<string, string>>;
  private fetchTimes?: Promise<Record<string, string>>;
  private pendingWrite = Promise.resolve();
  private usedKeys = new Set<string>();

  constructor(private cacheDir: string) {}

  async fetch(url: string): Promise<string> {
    return this.cached(url, async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return response.text();
    });
  }

  async cached(key: string, fresh: () => Promise<string>): Promise<string> {
    this.usedKeys.add(this.cacheKey(key));
    let text: string;
    try {
      text = await fresh();
    } catch (error) {
      const cachedEntry = await this.read(key);
      if (cachedEntry !== null) {
        this.warnings.push({
          url: key,
          reason: error instanceof Error ? error.message : String(error),
          cachedAt: cachedEntry.cachedAt
        });
        if (cachedEntry.cachedAt) {
          const ageDays = cacheAgeDays(cachedEntry.cachedAt);
          if (ageDays > STALE_CACHE_DAYS) {
            this.staleWarnings.push({ url: key, ageDays: Math.floor(ageDays) });
          }
        }
        return cachedEntry.text;
      }
      throw new Error(
        `Failed to fetch ${key} and no cache available: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    // A provider can fetch several sources concurrently. Serialize writes to shared indexes.
    const fetchedAt = new Date().toISOString();
    this.pendingWrite = this.pendingWrite.then(() => this.write(key, text, fetchedAt));
    await this.pendingWrite;
    return text;
  }

  async lastFetched(key: string): Promise<string | undefined> {
    const times = await this.readFetchTimes();
    return times[this.cacheKey(key)];
  }

  async pruneOrphans(): Promise<string[]> {
    const removed: string[] = [];
    const index = await this.readIndex();
    let indexChanged = false;

    for (const key of Object.keys(index)) {
      if (!this.usedKeys.has(key)) {
        const file = path.join(this.cacheDir, `${key}.txt`);
        await unlink(file).catch(() => undefined);
        removed.push(index[key] ?? key);
        delete index[key];
        indexChanged = true;
      }
    }

    if (indexChanged) {
      await this.writeRecord("_index.json", index);
    }

    const times = await this.readFetchTimes();
    const orphans = Object.keys(times).filter((key) => !(key in index));
    if (orphans.length) {
      for (const key of orphans) delete times[key];
      await this.writeRecord("_fetched.json", times);
    }

    const expectedFiles = new Set(Object.keys(index).map((key) => `${key}.txt`));
    expectedFiles.add("_index.json");
    expectedFiles.add("_fetched.json");
    try {
      const entries = await readdir(this.cacheDir);
      for (const entry of entries) {
        if (!expectedFiles.has(entry)) {
          await unlink(path.join(this.cacheDir, entry)).catch(() => undefined);
          removed.push(entry);
        }
      }
    } catch {
      // cache dir may not exist yet
    }

    return removed;
  }

  getWarnings(): CacheWarning[] {
    return [...this.warnings];
  }

  getStaleWarnings(): StaleCacheWarning[] {
    return [...this.staleWarnings];
  }

  private cacheKey(url: string): string {
    return createHash("sha256").update(url).digest("hex").slice(0, 16);
  }

  private cacheFile(url: string): string {
    return path.join(this.cacheDir, `${this.cacheKey(url)}.txt`);
  }

  private readIndex() {
    return this.indexCache ??= this.readRecord("_index.json");
  }

  private readFetchTimes() {
    return this.fetchTimes ??= this.readRecord("_fetched.json");
  }

  private async readRecord(name: string): Promise<Record<string, string>> {
    try {
      return JSON.parse(await readFile(path.join(this.cacheDir, name), "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
  }

  private async writeRecord(name: string, record: Record<string, string>): Promise<void> {
    const sorted = Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(path.join(this.cacheDir, name), JSON.stringify(sorted, null, 2) + "\n", "utf8");
  }

  private async write(url: string, text: string, fetchedAt: string): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true });
    const file = this.cacheFile(url);
    const existing = await readFile(file, "utf8").catch(() => null);
    if (existing !== text) {
      await writeFile(file, text, "utf8");
    }

    const key = this.cacheKey(url);
    const index = await this.readIndex();
    if (index[key] !== url) {
      index[key] = url;
      await this.writeRecord("_index.json", index);
    }
    const times = await this.readFetchTimes();
    times[key] = fetchedAt;
    await this.writeRecord("_fetched.json", times);
  }

  private async read(url: string): Promise<{ text: string; cachedAt?: string } | null> {
    const text = await readFile(this.cacheFile(url), "utf8").catch(() => null);
    if (text === null) return null;
    return { text, cachedAt: await this.lastFetched(url) };
  }
}
