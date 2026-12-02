// The expanded-access request letter, kept free of server code so the browser can build it.

export interface RequestLetterFields {
  physicianName: string;
  credentials: string;
  practice: string;
  phone: string;
  email: string;
  patientSummary: string;
  priorTreatments: string;
  rationale: string;
  urgent: boolean;
}

/** A request to the company for the drug and a Letter of Authorization. No patient identifiers are needed. */
export function requestLetter(drug: string, condition: string, f: RequestLetterFields, today: string): string {
  const name = f.physicianName || "[Physician name]";
  return [
    today,
    "",
    `To: Medical Affairs / Expanded Access Program, manufacturer of ${drug}`,
    "",
    `Re: ${f.urgent ? "URGENT " : ""}request for single-patient expanded access to ${drug} for ${condition}`,
    "",
    "Dear Expanded Access Team,",
    "",
    `I am requesting access to ${drug} for one of my patients with ${condition}, under FDA's single-patient expanded access pathway (21 CFR 312.310).${f.urgent ? " The patient's condition is urgent, and I may need to request emergency authorization from FDA." : ""}`,
    "",
    `Patient summary (no identifiers): ${f.patientSummary || "[age range, diagnosis, severity, relevant results]"}`,
    "",
    `Treatments already tried: ${f.priorTreatments || "[approved and other treatments tried, with outcomes]"}`,
    "",
    `Why ${drug}: ${f.rationale || "[clinical rationale and supporting evidence]"}`,
    "",
    `The patient is not able to take part in a clinical trial of ${drug}. If you agree, please provide the product and a Letter of Authorization so that I can submit Form FDA 3926. I will obtain IRB approval and informed consent, and report as FDA requires.`,
    "",
    "Sincerely,",
    "",
    `${name}${f.credentials ? `, ${f.credentials}` : ""}`,
    f.practice,
    [f.phone, f.email].filter(Boolean).join(" · "),
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n")
    .trim();
}
