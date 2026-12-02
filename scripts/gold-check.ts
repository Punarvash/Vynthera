// Checks the FDA approval status Vynthera shows against the gold set (scripts/gold-set.json), on a running server.
// Usage: node scripts/gold-check.ts http://localhost:3000   (GOLD_MIN sets the required accuracy, default 0.9)
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const minAccuracy = Number(process.env.GOLD_MIN ?? "0.9");

interface Pair {
  drug: string;
  condition: string;
  expect: "approved" | "off-label";
  specialty: string;
}

const { pairs } = JSON.parse(readFileSync(new URL("./gold-set.json", import.meta.url), "utf8")) as { pairs: Pair[] };

function shown(status: string | undefined): "approved" | "off-label" | "unknown" {
  if (status === "approved" || status === "likely-approved") return "approved";
  if (status === "off-label" || status === "limitation") return "off-label";
  return "unknown";
}

const results: { pair: Pair; got: string; raw?: string; failedChecks: number; ok: boolean }[] = [];
for (const pair of pairs) {
  const path = `/drug/${encodeURIComponent(pair.drug)}?${new URLSearchParams({ condition: pair.condition, tab: "evidence" })}`;
  try {
    const html = await (await fetch(base + path, { signal: AbortSignal.timeout(150_000) })).text();
    const raw = html.match(/data-label-status="([a-z-]+)"/)?.[1];
    const got = shown(raw);
    const failedChecks = (html.match(/Quote not found in the current source/g) ?? []).length;
    results.push({ pair, got, raw, failedChecks, ok: got === pair.expect });
  } catch (err) {
    results.push({ pair, got: `error: ${err instanceof Error ? err.message : String(err)}`, failedChecks: 0, ok: false });
  }
}

const correct = results.filter((r) => r.ok).length;
const accuracy = correct / results.length;
console.log(`\n=== Gold set: ${correct} of ${results.length} correct (${(accuracy * 100).toFixed(1)}%), required ${(minAccuracy * 100).toFixed(0)}%`);
for (const r of results) {
  const mark = r.ok ? "ok  " : "MISS";
  console.log(`${mark} ${r.pair.drug} for ${r.pair.condition} [${r.pair.specialty}]: expected ${r.pair.expect}, shown ${r.got}${r.raw && r.raw !== r.got ? ` (${r.raw})` : ""}${r.failedChecks ? `, ${r.failedChecks} failed quote check(s)` : ""}`);
}
const bySpecialty = new Map<string, { n: number; ok: number }>();
for (const r of results) {
  const s = bySpecialty.get(r.pair.specialty) ?? { n: 0, ok: 0 };
  s.n++;
  if (r.ok) s.ok++;
  bySpecialty.set(r.pair.specialty, s);
}
console.log("\nBy specialty:");
for (const [s, v] of [...bySpecialty.entries()].sort()) console.log(`  ${s}: ${v.ok}/${v.n}`);
const quoteFailures = results.reduce((n, r) => n + r.failedChecks, 0);
if (quoteFailures) console.log(`\n!! ${quoteFailures} claim(s) failed their quote check`);
if (accuracy < minAccuracy || quoteFailures > 0) process.exitCode = 1;
export {};
