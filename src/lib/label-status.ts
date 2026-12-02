import { coveringCategory } from "./indication-categories";
import { normalizeForMatch } from "./text";
import type { DrugLabel, LabelStatus } from "./types";

const STOPWORDS = new Set(["the", "and", "of", "in", "with", "for", "to", "a", "an", "or", "disease", "disorder", "syndrome"]);

const LIMITATIONS = /limitations?\s+of\s+use\s*:?/i;
// A Limitations of Use note ends where the next numbered subsection ("1.9 Hidradenitis Suppurativa") or the next
// sentence approving a use ("HUMIRA is indicated for...") begins; it does not run to the end of the section.
const NEXT_SUBSECTION = /\s\d{1,2}\.\d{1,2}\s+(?=[A-Z])/;
const NEXT_INDICATION = /(?<=[.!?])\s+(?=[^.!?]*?(?<!\bnot\s)\b(?:is|are)\s+indicated\b)/i;

/**
 * Split a label's Indications and Usage text into the approved uses and the Limitations of Use notes.
 * Labels with several indications can carry a note under one of them (ulcerative colitis) and approve more after it.
 */
export function splitIndications(text: string): { indicated: string; limits: string } {
  const indicated: string[] = [];
  const limits: string[] = [];
  let rest = text;
  for (let m = rest.match(LIMITATIONS); m && m.index !== undefined; m = rest.match(LIMITATIONS)) {
    indicated.push(rest.slice(0, m.index));
    const after = rest.slice(m.index + m[0].length);
    const ends = [after.search(NEXT_SUBSECTION), after.search(NEXT_INDICATION)].filter((i) => i >= 0);
    const end = ends.length ? Math.min(...ends) : after.length;
    limits.push(after.slice(0, end));
    rest = after.slice(end);
  }
  indicated.push(rest);
  return { indicated: indicated.join(" ").replace(/\s+/g, " ").trim(), limits: limits.join(" ").replace(/\s+/g, " ").trim() };
}

/**
 * Decide whether a condition appears in the FDA label's Indications and Usage section.
 * Text matching can miss synonyms (e.g. "T2DM"), so the UI always links to the label to verify.
 */
export function assessLabelStatus(label: DrugLabel | null, condition: string | undefined, synonyms: string[] = []): LabelStatus {
  if (!label) return { kind: "no-label" };
  const cond = condition?.trim();
  if (!cond) return { kind: "no-condition" };

  // Limitations of Use notes list uses the drug is NOT indicated for.
  const { indicated, limits } = splitIndications(label.indications);
  const indicatedText = ` ${normalizeForMatch(indicated)} `;
  const limitText = ` ${normalizeForMatch(limits)} `;
  const phrase = normalizeForMatch(cond);
  if (!phrase) return { kind: "no-condition" };

  // The condition as typed, then its MeSH synonyms ("T2DM" -> "type 2 diabetes mellitus").
  const phrases = [phrase, ...synonyms.map(normalizeForMatch).filter((p) => p.length > 2)];
  const exact = phrases.find((p) => indicatedText.includes(` ${p} `));
  if (exact) return { kind: "approved", matched: exact === phrase ? cond : exact };
  if (phrases.some((p) => limitText.includes(` ${p} `))) return { kind: "limitation", matched: cond };

  // Numbers and single letters are kept: "type 1" and "type 2" diabetes must not match each other.
  const tokens = phrase.split(" ").filter((t) => !STOPWORDS.has(t));
  const allTokens = (text: string) => tokens.length > 0 && tokens.every((t) => text.includes(` ${t} `));
  if (allTokens(indicatedText)) return { kind: "likely-approved", matched: tokens.join(", ") };

  // Labels that approve a body site or infection category ("infections of the ear, nose, and throat").
  const covering = coveringCategory(indicated, [cond, ...synonyms]);
  if (covering) return { kind: "likely-approved", matched: covering.wording, covers: covering.category };
  if (allTokens(limitText)) return { kind: "limitation", matched: cond };
  return { kind: "off-label" };
}

const STRENGTH: Record<LabelStatus["kind"], number> = { approved: 0, "likely-approved": 1, limitation: 2, "off-label": 3, "no-condition": 4, "no-label": 5 };

/** Brand (NDA/BLA) labels first: generic and over-the-counter labels can leave out uses the brand label lists. */
export function labelsByAuthority(labels: DrugLabel[]): DrugLabel[] {
  const brand = (l: DrugLabel) => l.applicationNumbers.some((n) => /^(NDA|BLA)/.test(n));
  return [...labels].sort((a, b) => Number(brand(b)) - Number(brand(a)) || b.indications.length - a.indications.length);
}

/**
 * Approval status across all of a drug's labels (brand, generic, prescription and over-the-counter): approved if any
 * label's indications include the condition. Returns the label that decided it, for quoting.
 */
export function assessAcrossLabels(labels: DrugLabel[], condition: string | undefined, synonyms: string[] = []): { status: LabelStatus; label: DrugLabel | null } {
  if (labels.length === 0) return { status: { kind: "no-label" }, label: null };
  const seen = new Set<string>();
  const distinct = labelsByAuthority(labels).filter((l) => (seen.has(l.indications) ? false : (seen.add(l.indications), true)));
  let best: { status: LabelStatus; label: DrugLabel } | null = null;
  for (const l of distinct) {
    const status = assessLabelStatus(l, condition, synonyms);
    if (!best || STRENGTH[status.kind] < STRENGTH[best.status.kind]) best = { status, label: l };
    if (status.kind === "approved") break;
  }
  return best ?? { status: { kind: "no-label" }, label: null };
}

export function labelStatusText(status: LabelStatus, drug: string, condition?: string): string {
  switch (status.kind) {
    case "approved":
      return status.matched.toLowerCase() === condition?.toLowerCase()
        ? `FDA-approved: "${condition}" appears in the indications on the ${drug} label.`
        : `FDA-approved: the ${drug} label indications include "${status.matched}", a synonym of ${condition}.`;
    case "likely-approved":
      if (status.covers) {
        return `FDA-approved for ${status.covers}: the ${drug} label indications cover "${status.matched}", which includes ${condition}. Check the label for the organisms and patients it covers.`;
      }
      if (status.byAi) {
        return `Probably FDA-approved: the ${drug} label indications say "${status.matched}", which appears to cover ${condition}. Confirm on the label.`;
      }
      return `Probably FDA-approved: the label indications mention ${status.matched}. Confirm the exact wording on the label.`;
    case "limitation":
      return `Not approved: the label lists "${condition}" under Limitations of Use.`;
    case "off-label":
      return `Off-label: "${condition}" is not among the FDA-approved uses listed on the ${drug} label. If the label uses different wording for this condition, it may still be approved, so check the label's indications.`;
    case "no-condition":
      return "Add the patient's condition to check off-label status.";
    case "no-label":
      return "No FDA label was found for this drug, so approval status could not be checked.";
  }
}
