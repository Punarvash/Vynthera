import { describe, expect, it } from "vitest";
import { demoLabel } from "../demo/responses";
import { toDrugLabel } from "../sources/openfda";
import { assessGrade } from "../grade";
import { quoteFound, reportErrorUrl, sentenceWith, summaryClaims } from "../claims";
import type { CostBundle } from "../costs";
import type { EvidenceBundle } from "../evidence";
import type { LabelStatus } from "../types";

const label = toDrugLabel(demoLabel)!;
const evidence = (labelStatus: LabelStatus, condition = "type 2 diabetes mellitus") =>
  ({
    drug: "metformin",
    condition,
    label,
    labelStatus,
    grade: assessGrade({ condition, counts: null, rated: [], conditionPhrases: [], directionsAssessed: false }),
  }) as unknown as EvidenceBundle;
const costs = {
  meta: { importedAt: "2026-11-30", nadac: { title: "NADAC", url: "https://download.medicaid.gov/nadac.csv", asOf: "2026-11-25", rows: 1 } },
  nadacAsOf: "2026-11-25",
  partDYear: 2024,
  generic: [
    { description: "METFORMIN HCL 500 MG TABLET", perUnit: 0.02, unit: "EA", effectiveDate: "2026-11-25", brand: false, otc: false },
    { description: "METFORMIN HCL 1000 MG TABLET", perUnit: 0.03, unit: "EA", effectiveDate: "2026-11-25", brand: false, otc: false },
  ],
  brand: [],
  genericRange: { min: 0.02, max: 0.03, unit: "EA" },
  brandRange: null,
  partD: [{ brand: "Metformin HCl", generic: "Metformin HCl", avgPerClaim: 7.85 }],
} as unknown as CostBundle;

describe("quote checks", () => {
  it("finds a quote regardless of case, spacing and punctuation", () => {
    expect(quoteFound("Type 2  Diabetes Mellitus", "...adults with type 2 diabetes mellitus.")).toBe(true);
    expect(quoteFound("type 1 diabetes", "adults with type 2 diabetes mellitus")).toBe(false);
    expect(quoteFound(undefined, "text")).toBe(false);
  });

  it("returns the whole sentence around a phrase, keeping decimals", () => {
    const text = "Take 0.5 mg daily. It is indicated for type 2 diabetes mellitus in adults. Other text.";
    expect(sentenceWith(text, "type 2 diabetes")).toBe("It is indicated for type 2 diabetes mellitus in adults.");
  });
});

describe("summary claims", () => {
  it("records an approval with its label sentence, high confidence and a passed check", () => {
    const claims = summaryClaims(evidence({ kind: "approved", matched: "type 2 diabetes mellitus" }), costs);
    const approval = claims.find((c) => c.id === "approval")!;
    expect(approval.confidence).toBe("high");
    expect(approval.check).toBe("passed");
    expect(approval.quote).toMatch(/type 2 diabetes mellitus/);
    expect(approval.source.url).toBe(label.dailyMedUrl);
  });

  it("fails the check when an approval rests on text the label does not contain", () => {
    const claims = summaryClaims(evidence({ kind: "approved", matched: "polycystic ovary syndrome" }, "polycystic ovary syndrome"), costs);
    expect(claims.find((c) => c.id === "approval")!.check).toBe("failed");
  });

  it("marks AI-matched approvals as low confidence and off-label results as medium", () => {
    const ai = summaryClaims(evidence({ kind: "likely-approved", matched: "made-up indication", byAi: true }), costs).find((c) => c.id === "approval")!;
    expect(ai.confidence).toBe("low");
    expect(ai.check).toBe("failed");
    const off = summaryClaims(evidence({ kind: "off-label" }, "polycystic ovary syndrome"), costs).find((c) => c.id === "approval")!;
    expect(off.confidence).toBe("medium");
    expect(off.check).toBe("not-applicable");
  });

  it("checks the lowest generic price against the products and cites NADAC with its date", () => {
    const cost = summaryClaims(evidence({ kind: "off-label" }), costs).find((c) => c.id === "cost-generic")!;
    expect(cost.check).toBe("passed");
    expect(cost.source.date).toBe("2026-11-25");
    expect(cost.statement).toMatch(/\$0\.020/);
  });

  it("checks the generic price within its pricing unit when liquids are priced per mL", () => {
    const mixed = {
      ...costs,
      generic: [...costs.generic, { description: "OSELTAMIVIR 6 MG/ML SUSP", perUnit: 0.005, unit: "ML", effectiveDate: "2026-11-25", brand: false, otc: false }],
    } as unknown as CostBundle;
    const cost = summaryClaims(evidence({ kind: "off-label" }), mixed).find((c) => c.id === "cost-generic")!;
    expect(cost.check).toBe("passed");
    expect(cost.statement).toBe("Generic from $0.020 per unit (NADAC).");
  });

  it("leaves out the approval claim when no condition is given", () => {
    expect(summaryClaims(evidence({ kind: "no-condition" }), costs).some((c) => c.id === "approval")).toBe(false);
  });
});

describe("error reports", () => {
  it("opens a pre-filled public GitHub issue with the claim and no patient details", () => {
    const url = new URL(reportErrorUrl({ topic: "FDA approval for this use", statement: "Off-label.", source: { name: "FDA label" } }, "metformin", "PCOS"));
    expect(url.origin + url.pathname).toBe("https://github.com/Punarvash/Vynthera/issues/new");
    expect(url.searchParams.get("title")).toBe("Possible error: FDA approval for this use, metformin for PCOS");
    expect(url.searchParams.get("body")).toMatch(/do not include any patient information/);
  });
});

describe("time limit for optional sources", () => {
  it("returns the fallback when a source is too slow or fails, and the value when it is quick", async () => {
    const { withDeadline } = await import("../http");
    const slow = new Promise<string>((r) => setTimeout(() => r("late"), 200));
    expect(await withDeadline(slow, 20, "fallback")).toBe("fallback");
    expect(await withDeadline(Promise.resolve("quick"), 50, "fallback")).toBe("quick");
    expect(await withDeadline(Promise.reject(new Error("down")), 50, "fallback")).toBe("fallback");
  });
});

describe("approval across all labels", () => {
  it("finds a use on the prescription label that the over-the-counter label leaves out", async () => {
    const { assessAcrossLabels } = await import("../label-status");
    const otc = { ...label, setId: "otc", applicationNumbers: ["NDA022032"], manufacturer: "OTC Co", indications: "Treats frequent heartburn (occurs 2 or more days a week)." };
    const rx = { ...label, setId: "rx", applicationNumbers: ["ANDA078878"], manufacturer: "Rx Co", indications: "Omeprazole is indicated for treatment of active duodenal ulcer and symptomatic gastroesophageal reflux disease (GERD) in adults." };
    const r = assessAcrossLabels([otc, rx], "gastroesophageal reflux disease");
    expect(r.status.kind).toBe("approved");
    expect(r.label?.manufacturer).toBe("Rx Co");
    expect(assessAcrossLabels([otc, rx], "psoriasis").status.kind).toBe("off-label");
    expect(assessAcrossLabels([], "psoriasis").status.kind).toBe("no-label");
  });
});

describe("Limitations of Use notes", () => {
  const humira =
    "1.1 Rheumatoid Arthritis HUMIRA is indicated for reducing signs and symptoms in adults with RA. 1.7 Ulcerative Colitis HUMIRA is indicated for the treatment of moderately to severely active ulcerative colitis in adults and pediatric patients 5 years of age and older. Limitations of Use: The effectiveness of HUMIRA has not been established in patients who have lost response to or were intolerant to TNF blockers. 1.8 Plaque Psoriasis HUMIRA is indicated for the treatment of adult patients with moderate to severe chronic plaque psoriasis. 1.9 Hidradenitis Suppurativa HUMIRA is indicated for the treatment of moderate to severe hidradenitis suppurativa in patients 12 years of age and older.";

  it("ends a note at the next numbered subsection, so later indications still count", async () => {
    const { splitIndications, assessLabelStatus } = await import("../label-status");
    const { indicated, limits } = splitIndications(humira);
    expect(limits).toMatch(/^The effectiveness of HUMIRA has not been established/);
    expect(limits).not.toMatch(/hidradenitis/i);
    expect(indicated).toMatch(/hidradenitis suppurativa in patients 12 years/);
    expect(assessLabelStatus({ ...label, indications: humira }, "hidradenitis suppurativa").kind).toBe("approved");
  });

  it("ends a note at the next sentence that approves a use, but not at one that says 'not indicated'", async () => {
    const { splitIndications, assessLabelStatus } = await import("../label-status");
    const text =
      "DRUG is indicated as an adjunct to diet and exercise in adults with type 2 diabetes mellitus. Limitations of Use: Not recommended in patients with type 1 diabetes mellitus. It is not indicated for diabetic ketoacidosis. DRUG is indicated to reduce cardiovascular death in adults with heart failure.";
    const { indicated, limits } = splitIndications(text);
    expect(limits).toBe("Not recommended in patients with type 1 diabetes mellitus. It is not indicated for diabetic ketoacidosis.");
    expect(indicated).toMatch(/heart failure/);
    expect(assessLabelStatus({ ...label, indications: text }, "type 1 diabetes mellitus").kind).toBe("limitation");
    expect(assessLabelStatus({ ...label, indications: text }, "heart failure").kind).toBe("approved");
    expect(assessLabelStatus({ ...label, indications: text }, "diabetic ketoacidosis").kind).toBe("limitation");
  });

  it("keeps a note that runs to the end of the section", async () => {
    const { splitIndications } = await import("../label-status");
    expect(splitIndications("X is indicated for A. Limitations of Use: not for B.")).toEqual({ indicated: "X is indicated for A.", limits: "not for B." });
    expect(splitIndications("X is indicated for A.")).toEqual({ indicated: "X is indicated for A.", limits: "" });
  });
});
