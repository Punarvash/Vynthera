// Every fact the summary card states, recorded with where it came from, the exact text it rests on, the rule that
// produced it, how sure that rule is, and an automatic check that the quoted text is really in the source.
import type { CostBundle } from "./costs";
import type { EvidenceBundle } from "./evidence";
import { labelStatusText, splitIndications } from "./label-status";
import { money, unitLabel } from "./costs";
import { firstSentences, truncate } from "./text";
import { ICD10_SOURCE_URL, type Icd10Match } from "./sources/icd10";

export type Confidence = "high" | "medium" | "low";
export type CheckResult = "passed" | "failed" | "not-applicable";

export interface Claim {
  id: string;
  topic: string;
  statement: string;
  source: { name: string; url?: string; date?: string };
  /** The exact source text the statement rests on, when there is one. */
  quote?: string;
  rule: string;
  confidence: Confidence;
  check: CheckResult;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9%.'" ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the quote appears in the source text, ignoring case, spacing and punctuation. */
export function quoteFound(quote: string | undefined, text: string | undefined): boolean {
  if (!quote || !text) return false;
  const q = normalize(quote);
  return q.length > 0 && normalize(text).includes(q);
}

/** The sentence of the source that contains a matched phrase, so the reader sees it in context. */
export function sentenceWith(text: string | undefined, phrase: string | undefined): string | undefined {
  if (!text || !phrase) return undefined;
  const target = normalize(phrase);
  const sentences = text.split(/(?<=[.!?])\s+(?=[^\d\s])/);
  return sentences.find((s) => normalize(s).includes(target))?.trim();
}

function approvalClaim(e: EvidenceBundle): Claim | null {
  const s = e.labelStatus;
  // Quote the label that decided the status, which can be a different product's label than the page's main one.
  const l = e.approvalLabel ?? e.label;
  if (s.kind === "no-condition") return null;
  const source = l ? { name: `FDA label (${l.manufacturer})`, url: l.dailyMedUrl, date: l.effectiveDate } : { name: "openFDA drug labels" };
  const base = { id: "approval", topic: "FDA approval for this use", statement: labelStatusText(s, e.drug, e.condition), source };
  const { indicated, limits } = splitIndications(l?.indications ?? "");
  switch (s.kind) {
    case "approved": {
      const quote = sentenceWith(indicated, s.matched) ?? s.matched;
      return {
        ...base,
        quote,
        rule: "The condition, or one of its MeSH synonyms, appears word for word in the label's Indications and Usage. Text under Limitations of Use never counts.",
        confidence: "high",
        check: quoteFound(s.matched, indicated) ? "passed" : "failed",
      };
    }
    case "likely-approved": {
      const quote = s.byAi ? s.matched : (sentenceWith(indicated, s.matched) ?? s.matched);
      return {
        ...base,
        quote,
        rule: s.byAi
          ? "No word-for-word match. An AI model proposed this indication sentence; it is shown only because it was found in the label text."
          : s.covers
            ? "The label approves a category of conditions that includes this one."
            : "Every word of the condition appears in the indications, though not as one phrase.",
        confidence: s.byAi ? "low" : "medium",
        check: s.byAi ? (quoteFound(s.matched, indicated) ? "passed" : "failed") : s.covers ? (quoteFound(s.matched, indicated) ? "passed" : "not-applicable") : "not-applicable",
      };
    }
    case "limitation":
      return {
        ...base,
        quote: sentenceWith(limits, e.condition),
        rule: "The condition appears under the label's Limitations of Use, which lists uses the drug is not approved for.",
        confidence: "high",
        check: "not-applicable",
      };
    case "off-label":
      return {
        ...base,
        rule: "Neither the condition nor any of its MeSH synonyms appears in the label's Indications and Usage. Different wording can be missed, so the label is linked.",
        confidence: "medium",
        check: "not-applicable",
      };
    case "no-label":
      return { ...base, rule: "openFDA has no label under this name.", confidence: "medium", check: "not-applicable" };
  }
}

function evidenceClaim(e: EvidenceBundle): Claim | null {
  if (e.grade.level === "needs-condition") return null;
  const downgrades = e.grade.domains.filter((d) => d.status === "downgraded").map((d) => d.name.toLowerCase());
  return {
    id: "evidence",
    topic: "Evidence strength",
    statement: `GRADE certainty: ${e.grade.label}.${downgrades.length ? ` Lowered for ${downgrades.join(", ")}.` : ""}`,
    source: { name: "PubMed (MEDLINE) study counts by design", url: `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(`${e.drug} ${e.condition ?? ""}`.trim())}` },
    rule: "GRADE: certainty starts from the strongest study design found (randomized trials high, observational low, case reports very low) and is lowered for each problem the checks find. The reasons are listed on the Evidence tab.",
    confidence: "medium",
    check: "not-applicable",
  };
}

function mechanismClaim(e: EvidenceBundle): Claim | null {
  const l = e.label;
  if (!l?.mechanism) return null;
  const quote = truncate(firstSentences(l.mechanism, 1), 300);
  return {
    id: "mechanism",
    topic: "Mechanism",
    statement: l.pharmClassEpc.length ? `Drug class: ${l.pharmClassEpc.map((c) => c.replace(/\s*\[EPC\]$/, "")).join(", ")}.` : "Mechanism of action from the label.",
    source: { name: `FDA label (${l.manufacturer})`, url: l.dailyMedUrl, date: l.effectiveDate },
    quote,
    rule: "Quoted from the label's Mechanism of Action section; the class is FDA's pharmacologic class for the product.",
    confidence: "high",
    check: quoteFound(quote.replace(/…$/, ""), l.mechanism) ? "passed" : "failed",
  };
}

function costClaims(c: CostBundle): Claim[] {
  const out: Claim[] = [];
  const nadac = c.meta.nadac;
  if (c.genericRange) {
    const { min, unit } = c.genericRange;
    // The range covers the most common pricing unit only (tablets "EA", liquids "ML"), so check against those products.
    const lowest = Math.min(...c.generic.filter((p) => p.unit === unit).map((p) => p.perUnit));
    out.push({
      id: "cost-generic",
      topic: "Generic pharmacy cost",
      statement: `Generic from ${money(min)} ${unitLabel(unit)} (NADAC).`,
      source: { name: "NADAC, data.medicaid.gov", url: nadac?.url ?? "https://data.medicaid.gov/nadac", date: c.nadacAsOf },
      rule: "The lowest NADAC price among the drug's generic products in the weekly file, for its most common pricing unit (products priced in other units are compared separately on the Costs tab).",
      confidence: "high",
      check: Math.abs(lowest - min) < 1e-9 ? "passed" : "failed",
    });
  }
  const perFill = c.partD.find((r) => r.brand.toLowerCase() === r.generic.toLowerCase()) ?? c.partD[0];
  if (perFill) {
    out.push({
      id: "cost-medicare",
      topic: "Medicare cost per fill",
      statement: `${perFill.brand}: ${money(perFill.avgPerClaim)} per fill in Medicare Part D (${c.partDYear}), plan and patient together.`,
      source: { name: "CMS Medicare Part D Spending by Drug", url: c.meta.partD?.url, date: String(c.partDYear) },
      rule: "Average total cost per claim for this product, as published by CMS.",
      confidence: "high",
      check: c.partD.includes(perFill) ? "passed" : "failed",
    });
  }
  return out;
}

function boxedWarningClaim(e: EvidenceBundle): Claim | null {
  const l = e.label;
  if (!l) return null;
  return {
    id: "boxed-warning",
    topic: "Boxed warning",
    statement: l.boxedWarning ? "The label has a boxed warning (see Patient info)." : "The label has no boxed warning.",
    source: { name: `FDA label (${l.manufacturer})`, url: l.dailyMedUrl, date: l.effectiveDate },
    quote: l.boxedWarning ? truncate(firstSentences(l.boxedWarning, 1), 240) : undefined,
    rule: "Read from the label's Boxed Warning section.",
    confidence: "high",
    check: l.boxedWarning ? (quoteFound(truncate(firstSentences(l.boxedWarning, 1), 240).replace(/…$/, ""), l.boxedWarning) ? "passed" : "failed") : "not-applicable",
  };
}

function icd10Claim(condition: string | undefined, m: Icd10Match | null | undefined): Claim | null {
  if (!condition || !m) return null;
  return {
    id: "icd10",
    topic: "ICD-10-CM code",
    statement: `Suggested code for ${condition}: ${m.best.code} (${m.best.name}).`,
    source: { name: "ICD-10-CM, NLM Clinical Tables", url: ICD10_SOURCE_URL },
    quote: `${m.best.code} ${m.best.name}`,
    rule: "The code whose official name covers the most words of the condition, with the fewest extra words. Codes can be more specific than the condition name, so confirm before billing or submitting.",
    confidence: "medium",
    check: "not-applicable",
  };
}

/** The facts on the summary card, each with its source and check. */
export function summaryClaims(e: EvidenceBundle, c: CostBundle, icd10?: Icd10Match | null): Claim[] {
  return [approvalClaim(e), icd10Claim(e.condition, icd10), evidenceClaim(e), mechanismClaim(e), ...costClaims(c), boxedWarningClaim(e)].filter((x): x is Claim => x !== null);
}

const REPO_ISSUES = "https://github.com/Punarvash/Vynthera/issues/new";

/** A pre-filled public error report for a claim. No patient information is included. */
export function reportErrorUrl(claim: Pick<Claim, "topic" | "statement" | "source">, drug: string, condition?: string): string {
  const title = `Possible error: ${claim.topic}, ${drug}${condition ? ` for ${condition}` : ""}`;
  const body = [
    `**Drug:** ${drug}`,
    condition ? `**Condition:** ${condition}` : "",
    `**What Vynthera shows:** ${claim.statement}`,
    `**Source:** ${claim.source.name}${claim.source.url ? ` (${claim.source.url})` : ""}`,
    "",
    "**What is wrong, and the correct source:**",
    "",
    "_Please do not include any patient information._",
  ]
    .filter((x) => x !== "")
    .join("\n");
  return `${REPO_ISSUES}?${new URLSearchParams({ title, body, labels: "data-error" })}`;
}
