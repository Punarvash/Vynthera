import { describe, expect, it } from "vitest";
import { EMERGENCY_STEPS, NON_EMERGENCY_STEPS, toProgram } from "../expanded-access";
import { requestLetter } from "../expanded-access-letter";

describe("expanded-access programs", () => {
  it("reads status, sponsor, types and contacts from a ClinicalTrials.gov record", () => {
    const p = toProgram({
      protocolSection: {
        identificationModule: { nctId: "NCT07675031", briefTitle: "Managed Access Program of Venglustat in Type 3 Gaucher Disease" },
        statusModule: { overallStatus: "AVAILABLE" },
        sponsorCollaboratorsModule: { leadSponsor: { name: "Sanofi" } },
        designModule: { expandedAccessTypes: { treatment: true } },
        contactsLocationsModule: { centralContacts: [{ name: "Trial Transparency email recommended", phone: "800-633-1610", email: "x@example.com" }] },
      },
    });
    expect(p).toMatchObject({
      nctId: "NCT07675031",
      status: "available",
      sponsor: "Sanofi",
      types: ["Treatment IND or protocol"],
      url: "https://clinicaltrials.gov/study/NCT07675031",
    });
    expect(p?.contacts[0].phone).toBe("800-633-1610");
    expect(toProgram({ protocolSection: { statusModule: { overallStatus: "NO_LONGER_AVAILABLE" } } })).toBeNull();
  });

  it("states FDA's timelines", () => {
    expect(NON_EMERGENCY_STEPS.join(" ")).toMatch(/Form FDA 3926/);
    expect(NON_EMERGENCY_STEPS.join(" ")).toMatch(/30 days after FDA receives/);
    expect(EMERGENCY_STEPS.join(" ")).toMatch(/5 business days/);
    expect(EMERGENCY_STEPS.join(" ")).toMatch(/15 business days/);
  });
});

describe("request letter", () => {
  const fields = { physicianName: "Dr. A. Lee", credentials: "MD", practice: "Lee Clinic", phone: "555-0100", email: "", patientSummary: "Adult with type 3 Gaucher disease", priorTreatments: "Enzyme replacement", rationale: "Neurological progression", urgent: false };

  it("asks the company for the drug and a Letter of Authorization under the single-patient pathway", () => {
    const l = requestLetter("venglustat", "Gaucher disease", fields, "December 2, 2026");
    expect(l).toMatch(/single-patient expanded access to venglustat for Gaucher disease/);
    expect(l).toMatch(/21 CFR 312\.310/);
    expect(l).toMatch(/Letter of Authorization so that I can submit Form FDA 3926/);
    expect(l).toMatch(/Dr\. A\. Lee, MD/);
    expect(l).not.toMatch(/\n\n\n/);
  });

  it("marks urgent requests and fills placeholders for missing details", () => {
    const l = requestLetter("venglustat", "Gaucher disease", { ...fields, urgent: true, patientSummary: "" }, "today");
    expect(l).toMatch(/URGENT request/);
    expect(l).toMatch(/emergency authorization/);
    expect(l).toMatch(/\[age range, diagnosis, severity, relevant results\]/);
  });
});
