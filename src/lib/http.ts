import { demoResponse } from "./demo/responses";

export class SourceError extends Error {
  constructor(
    public readonly source: string,
    message: string,
    public readonly status?: number,
  ) {
    super(`${source}: ${message}`);
    this.name = "SourceError";
  }
}

const TIMEOUT_MS = 8000;

export function isDemoMode(): boolean {
  return process.env.VYNTHERA_DEMO_DATA === "1";
}

/**
 * Minimum gap between requests to hosts with strict rate limits.
 * NCBI allows 3 requests/second without an API key and 10 with one; openFDA allows 240/minute.
 */
function minIntervalMs(host: string): number {
  if (host === "eutils.ncbi.nlm.nih.gov") return process.env.NCBI_API_KEY ? 120 : 360;
  if (host === "api.fda.gov") return process.env.OPENFDA_API_KEY ? 60 : 260;
  // data.cms.gov answers bursts with 429 "exceeded the rate limits".
  if (host === "data.cms.gov") return 400;
  return 0;
}

const nextSlot = new Map<string, number>();

/**
 * Hosts that timed out or failed several times in a row are skipped for a short while, so a page that needs many
 * calls to a source that is down fails fast instead of waiting out every timeout.
 */
const OUTAGE_AFTER = 3;
const OUTAGE_MS = 60_000;
const outages = new Map<string, { failures: number; until: number }>();

function hostIsDown(host: string): boolean {
  const o = outages.get(host);
  return Boolean(o && o.failures >= OUTAGE_AFTER && Date.now() < o.until);
}

function noteResult(host: string, ok: boolean): void {
  if (ok) {
    outages.delete(host);
    return;
  }
  const o = outages.get(host) ?? { failures: 0, until: 0 };
  o.failures += 1;
  if (o.failures >= OUTAGE_AFTER) o.until = Date.now() + OUTAGE_MS;
  outages.set(host, o);
}

async function waitForSlot(host: string): Promise<void> {
  const gap = minIntervalMs(host);
  if (!gap) return;
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + gap);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

interface RequestOptions {
  timeoutMs?: number;
  /** Do not log failed responses (for lookups where failure is expected, like non-open-access full texts). */
  quiet?: boolean;
}

/** With VYNTHERA_TIMING=1, every 30 seconds log the requests still open and how far ahead each rate-limit queue is booked. */
const inFlight = new Map<number, { host: string; since: number }>();
let nextId = 0;
if (process.env.VYNTHERA_TIMING === "1") {
  setInterval(() => {
    const now = Date.now();
    const open = [...inFlight.values()].map((r) => `${r.host} ${Math.round((now - r.since) / 1000)}s`);
    const queues = [...nextSlot.entries()].filter(([, at]) => at > now).map(([h, at]) => `${h} +${Math.round((at - now) / 1000)}s`);
    if (open.length || queues.length) console.warn(`[open] ${new Date(now).toISOString().slice(11, 19)} ${open.length} requests: ${open.slice(0, 12).join(", ")} | queued: ${queues.join(", ") || "none"}`);
  }, 30_000).unref();
}

/** With VYNTHERA_TIMING=1, log requests that waited in the rate-limit queue or took more than 3 seconds. */
function logTiming(host: string, waitedMs: number, tookMs: number, outcome: string): void {
  if (process.env.VYNTHERA_TIMING === "1" && (waitedMs > 3000 || tookMs > 3000)) {
    console.warn(`[slow] ${host} waited ${waitedMs} ms, took ${tookMs} ms, ${outcome}`);
  }
}

async function request(source: string, url: string, init?: RequestInit, opts: RequestOptions = {}): Promise<Response> {
  if (isDemoMode()) {
    return demoResponse(url, init);
  }
  const host = new URL(url).hostname;
  if (hostIsDown(host)) throw new SourceError(source, "timed out");
  for (let attempt = 0; ; attempt++) {
    const queued = Date.now();
    const id = nextId++;
    inFlight.set(id, { host, since: queued });
    await waitForSlot(host);
    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { "User-Agent": "Vynthera/0.1 (clinical evidence lookup)", ...init?.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      });
    } catch (err) {
      noteResult(host, false);
      logTiming(host, started - queued, Date.now() - started, "failed");
      const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "could not be reached";
      throw new SourceError(source, reason);
    } finally {
      inFlight.delete(id);
    }
    // Back off and retry when rate-limited or briefly unavailable.
    if ((res.status === 429 || res.status === 503) && attempt < 2) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await new Promise((r) => setTimeout(r, Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : 800 * (attempt + 1)));
      continue;
    }
    logTiming(host, started - queued, Date.now() - started, String(res.status));
    noteResult(host, res.status < 500);
    if (!res.ok && res.status !== 404 && !opts.quiet) {
      // Log the body (e.g. a GraphQL validation message) for debugging; the user sees a plain message.
      const body = await res.clone().text().catch(() => "");
      console.error(`${source} HTTP ${res.status} for ${url.replace(/api_key=[^&]+/, "api_key=***").slice(0, 200)}: ${body.slice(0, 500)}`);
    }
    return res;
  }
}

/**
 * Fetch JSON from a public data source. `notFoundAs` lets APIs that answer
 * "no matches" with a 404 (openFDA does) return an empty value instead of failing.
 */
export async function getJson<T>(
  source: string,
  url: string,
  options: { init?: RequestInit; notFoundAs?: T } & RequestOptions = {},
): Promise<T> {
  const res = await request(source, url, options.init, options);
  if (res.status === 404 && options.notFoundAs !== undefined) {
    return options.notFoundAs;
  }
  if (!res.ok) {
    throw new SourceError(source, `responded with HTTP ${res.status}`, res.status);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError(source, "returned a response that could not be read");
  }
}

export async function getText(source: string, url: string, opts: RequestOptions = {}): Promise<string> {
  const res = await request(source, url, undefined, opts);
  if (!res.ok) {
    throw new SourceError(source, `responded with HTTP ${res.status}`, res.status);
  }
  return res.text();
}

export function describeError(err: unknown): string {
  if (err instanceof SourceError) return err.message;
  if (err instanceof Error) return err.message;
  return "Unknown error";
}

/**
 * Resolves to `fallback` if `promise` has not settled within `ms`, so an optional source that is slow or down
 * (citation counts, preprints) cannot hold up the whole page. The slow request is left to finish on its own.
 */
export function withDeadline<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}
