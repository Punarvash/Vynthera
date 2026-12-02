import { cacheLife } from "next/cache";
import { getJson } from "./http";

// "Options when nothing is approved": expanded-access (compassionate use) programs from ClinicalTrials.gov and the
// steps a physician follows, taken from FDA's expanded access and Right to Try pages (checked December 2026).

export interface ExpandedAccessProgram {
  nctId: string;
  title: string;
  url: string;
  status: "available" | "temporarily-unavailable" | "no-longer-available" | "approved-for-marketing" | "other";
  sponsor?: string;
  /** Individual patients, intermediate-size groups, or a treatment IND/protocol. */
  types: string[];
  contacts: { name: string; phone?: string; email?: string }[];
}

interface RawStudy {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    designModule?: { expandedAccessTypes?: { individual?: boolean; intermediate?: boolean; treatment?: boolean } };
    contactsLocationsModule?: { centralContacts?: { name?: string; phone?: string; email?: string }[] };
  };
}

const STATUS: Record<string, ExpandedAccessProgram["status"]> = {
  AVAILABLE: "available",
  TEMPORARILY_NOT_AVAILABLE: "temporarily-unavailable",
  NO_LONGER_AVAILABLE: "no-longer-available",
  APPROVED_FOR_MARKETING: "approved-for-marketing",
};

const ORDER: ExpandedAccessProgram["status"][] = ["available", "temporarily-unavailable", "approved-for-marketing", "no-longer-available", "other"];

export function toProgram(s: RawStudy): ExpandedAccessProgram | null {
  const p = s.protocolSection;
  const nctId = p?.identificationModule?.nctId;
  if (!nctId) return null;
  const t = p?.designModule?.expandedAccessTypes ?? {};
  return {
    nctId,
    title: p?.identificationModule?.briefTitle ?? nctId,
    url: `https://clinicaltrials.gov/study/${nctId}`,
    status: STATUS[p?.statusModule?.overallStatus ?? ""] ?? "other",
    sponsor: p?.sponsorCollaboratorsModule?.leadSponsor?.name,
    types: [t.individual && "Individual patients", t.intermediate && "Intermediate-size groups", t.treatment && "Treatment IND or protocol"].filter((x): x is string => Boolean(x)),
    contacts: (p?.contactsLocationsModule?.centralContacts ?? []).filter((c) => c.name).map((c) => ({ name: c.name as string, phone: c.phone, email: c.email })).slice(0, 2),
  };
}

/** Expanded-access records for a drug and/or condition, available ones first. */
export async function expandedAccessPrograms(params: { drug?: string; condition?: string }): Promise<ExpandedAccessProgram[]> {
  "use cache";
  cacheLife("days");
  if (!params.drug && !params.condition) return [];
  const q = new URLSearchParams({
    "query.term": "AREA[StudyType]EXPANDED_ACCESS",
    pageSize: "25",
    fields: "NCTId,BriefTitle,OverallStatus,LeadSponsorName,DesignModule,ContactsLocationsModule",
  });
  if (params.drug) q.set("query.intr", params.drug);
  if (params.condition) q.set("query.cond", params.condition);
  const data = await getJson<{ studies?: RawStudy[] }>("ClinicalTrials.gov", `https://clinicaltrials.gov/api/v2/studies?${q}`);
  return (data.studies ?? [])
    .map(toProgram)
    .filter((x): x is ExpandedAccessProgram => x !== null)
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}

export const FDA_EA_FORMS_URL = "https://www.fda.gov/news-events/expanded-access/expanded-access-how-submit-request-forms";
export const FDA_RTT_URL = "https://www.fda.gov/patients/learn-about-expanded-access-and-other-treatment-options/right-try";
export const NAVIGATOR_DIRECTORY_URL = "https://navigator.reaganudall.org/company-directory";
export const EREQUEST_URL = "https://erequest.navigator.reaganudall.org/";
export const FORM_3926_GUIDANCE_URL =
  "https://www.fda.gov/regulatory-information/search-fda-guidance-documents/individual-patient-expanded-access-applications-form-fda-3926";

/** Single-patient expanded access steps, as FDA describes them. */
export const NON_EMERGENCY_STEPS = [
  "Ask the company for the drug and a Letter of Authorization (LOA) that lets FDA refer to its application. FDA can help find the company contact.",
  "Submit Form FDA 3926 with the LOA, online through Expanded Access eRequest or by mail.",
  "Get IRB approval. On Form 3926 you can ask to have the IRB chair (or a designated member) approve it instead of the full board.",
  "Get written informed consent from the patient or their legally authorized representative.",
  "Start treatment 30 days after FDA receives the application, or sooner if FDA says treatment may proceed.",
];

export const EMERGENCY_STEPS = [
  "Ask the company for the drug and a Letter of Authorization.",
  "Call the FDA review division (or use another rapid route) to request emergency use. FDA can authorize by phone, and treatment can start right away.",
  "Get informed consent.",
  "Tell the IRB within 5 business days of starting treatment.",
  "Send Form FDA 3926 with the LOA within 15 business days of FDA's authorization.",
];

export const RIGHT_TO_TRY = {
  patient: "Diagnosed with a life-threatening disease or condition, has tried all approved treatment options, and cannot take part in a clinical trial.",
  drug: "Has completed Phase 1, is not approved by FDA for any use, is under active development (application filed or in a pivotal trial under an active IND), and has not been discontinued or put on clinical hold.",
  note: "FDA does not review individual Right to Try requests; the company decides whether to provide the drug.",
};
