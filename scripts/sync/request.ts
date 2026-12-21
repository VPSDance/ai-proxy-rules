const maxAttempts = 3;
const timeoutMs = 15_000;
const maxWaitMs = 30_000;

interface RequestOptions {
  redirect?: RequestInit["redirect"];
  extract?: (body: string) => string;
}

export function validateRuleText(text: string): string {
  if (!text.trim() || /^\s*<(?:!doctype\s+html|html)\b/i.test(text)) {
    throw new Error("Unexpected empty or HTML rule data");
  }
  return text;
}

function retryAfterMs(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

// Retry a single upstream read, never an entire catalog or cache write.
export async function fetchUpstream(url: string, options: RequestOptions = {}): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: options.redirect });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      }
      const body = await response.text();
      return validateRuleText(options.extract ? options.extract(body) : body);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const retryable = !response || response.ok || response.status === 408 ||
        response.status === 429 || response.status >= 500;
      const requested = retryAfterMs(response?.headers.get("retry-after") ?? null);
      const delay = Math.max(1000 * 2 ** (attempt - 1), requested);
      if (!retryable || attempt >= maxAttempts || delay > maxWaitMs) {
        const detail = delay > maxWaitMs ? "; Retry-After exceeds 30s" : "";
        throw new Error(`${url}: ${reason} (attempt ${attempt}/${maxAttempts}${detail})`, { cause: error });
      }
      console.info(`[retry] ${url}: ${reason}; attempt ${attempt + 1}/${maxAttempts} in ${delay}ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
