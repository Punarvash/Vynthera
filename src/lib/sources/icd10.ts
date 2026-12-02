import { cacheLife } from "next/cache";
import { getJson, isDemoMode } from "../http";

// ICD-10-CM codes from the National Library of Medicine's Clinical Tables service (free, no key):
// https://clinicaltables.nlm.nih.gov/apidoc/icd10cm/v3/doc.html
const SOURCE = "ICD-10-CM (NLM Clinical Tables)";
const BASE = "https://clinicaltables.nlm.nih.gov/api/icd10cm/v3/search";
export const ICD10_SOURCE_URL = "https://clinicaltables.nlm.nih.gov/apidoc/icd10cm/v3/doc.html";

export interface Icd10Code {
  code: string;
  name: string;
}

export interface Icd10Match {
  /** The best-matching code for the condition, to be confirmed by the physician. */
  best: Icd10Code;
  /** Other close codes, e.g. more specific subcodes. */
  others: Icd10Code[];
}

type Response = [number, string[], unknown, [string, string][]];

/** "E28.2", "M05.79", "F32.A": a letter, two characters, then optionally a dot and up to four more. */
export function isIcd10Code(q: string): boolean {
  return /^[A-TV-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/i.test(q.trim());
}

// "without complications" and "unspecified" mark the general code, so they do not count as extra words.
const STOP = new Set(["of", "the", "and", "with", "in", "to", "a", "an", "or", "disease", "disorder", "syndrome", "unspecified", "without", "complications"]);

/** Rough word stems, so "ovary" and "ovarian", "diabetes" and "diabetic" count as the same word. */
function stems(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    // Long words keep 6 letters ("hypertension" and "hyperlipidemia" stay apart); mid-length words keep 4 ("ovary", "ovarian").
    .map((w) => (w.length >= 8 ? w.slice(0, 6) : w.length >= 5 ? w.slice(0, 4) : w));
}

/**
 * The code whose name best covers the condition's words. A code qualifies only if it covers most of them; among those,
 * fewer extra words wins (so "Polycystic ovarian syndrome" beats a longer, more specific name), then the shorter code.
 */
export function bestCode(condition: string, rows: Icd10Code[]): Icd10Match | null {
  const want = [...new Set(stems(condition))];
  if (want.length === 0) return null;
  const scored = rows
    .map((r) => {
      const have = new Set(stems(r.name));
      // Numbers must match exactly: type 2 diabetes is never type 1.
      const numbersMatch = want.filter((w) => /^\d+$/.test(w)).every((w) => have.has(w)) && [...have].filter((w) => /^\d+$/.test(w)).every((w) => want.includes(w));
      const covered = numbersMatch ? want.filter((w) => have.has(w)).length / want.length : 0;
      const extra = [...have].filter((w) => !want.includes(w)).length;
      return { r, covered, extra };
    })
    .filter((x) => x.covered >= 0.75)
    .sort((a, b) => b.covered - a.covered || a.extra - b.extra || a.r.code.length - b.r.code.length);
  if (scored.length === 0) return null;
  const best = scored[0].r;
  // Related codes: the best code's own subcodes first, then other close matches.
  const others = rows.filter((r) => r.code !== best.code && (r.code.startsWith(best.code.split(".")[0]) || scored.some((s) => s.r === r))).slice(0, 4);
  return { best, others };
}

async function search(terms: string, max = 12): Promise<Icd10Code[]> {
  const url = `${BASE}?sf=code,name&df=code,name&maxList=${max}&terms=${encodeURIComponent(terms)}`;
  const data = await getJson<Response>(SOURCE, url, { quiet: true });
  return (data[3] ?? []).map(([code, name]) => ({ code, name }));
}

/** Suggested ICD-10-CM code for a condition name, or null when no code clearly matches. */
export async function icd10ForCondition(condition: string): Promise<Icd10Match | null> {
  "use cache";
  cacheLife("weeks");
  if (isDemoMode() || !condition.trim()) return null;
  const direct = bestCode(condition, await search(condition));
  if (direct) return direct;
  // The service matches word beginnings, so "ovary" misses "ovarian"; retry with shortened words ("poly ovar synd").
  const short = condition
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.slice(0, 4) : w))
    .join(" ");
  return short && short !== condition.toLowerCase() ? bestCode(condition, await search(short)) : null;
}

/** The name of an ICD-10-CM code, e.g. "E28.2" -> "Polycystic ovarian syndrome". */
export async function icd10Name(code: string): Promise<Icd10Code | null> {
  "use cache";
  cacheLife("weeks");
  if (isDemoMode() || !isIcd10Code(code)) return null;
  const rows = await search(code.toUpperCase(), 5);
  return rows.find((r) => r.code.toUpperCase() === code.trim().toUpperCase()) ?? null;
}

/**
 * A searchable condition from an ICD-10-CM name: "Type 2 diabetes mellitus without complications" -> "Type 2 diabetes
 * mellitus"; "Rheumatoid arthritis with rheumatoid factor of multiple sites ..." -> "Rheumatoid arthritis".
 */
export function conditionFromCodeName(name: string): string {
  return name.split(/,| without | with /i)[0].trim() || name;
}
