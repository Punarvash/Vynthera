import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { getJson, isDemoMode } from "./http";
import { stripTags } from "./text";
import { recruitingForCondition } from "./sources/clinicaltrials";

// The drug page's rare-disease card: Orphanet's rare disease list (imported weekly from Orphadata, CC BY 4.0) for
// prevalence, onset, inheritance and codes, the MedlinePlus Genetics summary (NLM, public domain) for the plain-language
// overview and genes, and ClinicalTrials.gov for recruiting studies.

/** [ORPHAcode, name, synonyms, prevalence, ages of onset, inheritance, ICD-10 codes, Orphanet link] */
type Row = [string, string, string[], string, string[], string[], string[], string];

export interface RareDisorder {
  orphaCode: string;
  name: string;
  synonyms: string[];
  prevalence?: string;
  onset: string[];
  inheritance: string[];
  icd10: string[];
  orphanetUrl: string;
}

export interface GeneticsSummary {
  name: string;
  url: string;
  overview: string[];
  inheritance: string[];
  genes: { symbol: string; url: string }[];
  /** When MedlinePlus last published the page (its "reviewed" date can be much older). */
  updated?: string;
}

export interface RareDiseaseCard {
  disorder: RareDisorder;
  genetics: GeneticsSummary | null;
  trials: { count: number; url: string } | null;
}

interface RareFile {
  disorders: Row[];
  genetics: Record<string, string>;
}

const DEMO: RareFile = {
  disorders: [["355", "Gaucher disease", ["Glucocerebrosidase deficiency"], "1-9 / 100 000 (Europe)", ["All ages"], ["Autosomal recessive"], ["E75.2"], "https://www.orpha.net/consor/cgi-bin/OC_Exp.php?lng=en&Expert=355"]],
  genetics: { "gaucher disease": "gaucher-disease" },
};

let file: Promise<RareFile | null> | null = null;

function loadFile(): Promise<RareFile | null> {
  if (isDemoMode()) return Promise.resolve(DEMO);
  file ??= readFile(path.join(process.cwd(), "data", "search", "rare-diseases.json"), "utf8")
    .then((t) => JSON.parse(t) as RareFile)
    .catch(() => null);
  return file;
}

export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

let byName: Promise<Map<string, Row>> | null = null;

function nameIndex(): Promise<Map<string, Row>> {
  byName ??= loadFile().then((f) => {
    const m = new Map<string, Row>();
    for (const r of f?.disorders ?? []) for (const n of [r[1], ...r[2]]) {
      const k = normalizeName(n);
      if (k && !m.has(k)) m.set(k, r);
    }
    return m;
  });
  return byName;
}

function toDisorder(r: Row): RareDisorder {
  return { orphaCode: r[0], name: r[1], synonyms: r[2], prevalence: r[3] || undefined, onset: r[4], inheritance: r[5], icd10: r[6], orphanetUrl: r[7] };
}

/** The rare disorder (in Orphanet's list) a condition name refers to, by its name or a listed synonym; null if not rare. */
export async function findRareDisorder(condition: string | undefined): Promise<RareDisorder | null> {
  if (!condition) return null;
  const r = (await nameIndex()).get(normalizeName(condition));
  return r ? toDisorder(r) : null;
}

async function geneticsSlug(names: string[]): Promise<string | undefined> {
  const g = (await loadFile())?.genetics ?? {};
  for (const n of names) {
    const slug = g[n.toLowerCase()] ?? g[normalizeName(n)];
    if (slug) return slug;
  }
  return undefined;
}

interface GeneticsJson {
  name?: string;
  ghr_page?: string;
  published?: string;
  "text-list"?: { text?: { html?: string; "text-role"?: string } }[];
  "inheritance-pattern-list"?: { "inheritance-pattern"?: { memo?: string } }[];
  "related-gene-list"?: { "related-gene"?: { "gene-symbol"?: string; "ghr-page"?: string } }[];
}

/** Paragraphs of a MedlinePlus Genetics description, as plain text. */
export function paragraphs(html: string | undefined, max = 3): string[] {
  return (html ?? "")
    .split(/<\/p>/i)
    .map((p) => stripTags(p).replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0)
    .slice(0, max);
}

export async function geneticsSummary(slug: string): Promise<GeneticsSummary | null> {
  "use cache";
  cacheLife("weeks");
  if (isDemoMode()) return null;
  const d = await getJson<GeneticsJson>("MedlinePlus Genetics", `https://medlineplus.gov/download/genetics/condition/${encodeURIComponent(slug)}.json`, { notFoundAs: {} });
  if (!d.name) return null;
  const description = d["text-list"]?.find((t) => t.text?.["text-role"] === "description")?.text?.html;
  return {
    name: d.name,
    url: d.ghr_page ?? `https://medlineplus.gov/genetics/condition/${slug}`,
    overview: paragraphs(description),
    inheritance: (d["inheritance-pattern-list"] ?? []).map((i) => i["inheritance-pattern"]?.memo ?? "").filter(Boolean),
    genes: (d["related-gene-list"] ?? [])
      .map((g) => ({ symbol: g["related-gene"]?.["gene-symbol"] ?? "", url: g["related-gene"]?.["ghr-page"] ?? "" }))
      .filter((g) => g.symbol)
      .slice(0, 12),
    updated: d.published,
  };
}

/** Everything the rare-disease card shows for a condition, or null when the condition is not a listed rare disease. */
export async function rareDiseaseCard(condition: string | undefined): Promise<RareDiseaseCard | null> {
  const disorder = await findRareDisorder(condition);
  if (!disorder || !condition) return null;
  const slug = await geneticsSlug([condition, disorder.name, ...disorder.synonyms]);
  const [genetics, trials] = await Promise.all([
    slug ? geneticsSummary(slug).catch(() => null) : Promise.resolve(null),
    isDemoMode() ? Promise.resolve(null) : recruitingForCondition(disorder.name).catch(() => null),
  ]);
  return { disorder, genetics, trials };
}
