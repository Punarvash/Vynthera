import { KeyRound } from "lucide-react";
import clsx from "clsx";
import {
  EMERGENCY_STEPS,
  EREQUEST_URL,
  expandedAccessPrograms,
  FDA_EA_FORMS_URL,
  FDA_RTT_URL,
  FORM_3926_GUIDANCE_URL,
  NAVIGATOR_DIRECTORY_URL,
  NON_EMERGENCY_STEPS,
  RIGHT_TO_TRY,
  type ExpandedAccessProgram,
} from "@/lib/expanded-access";
import { loadEvidence } from "@/lib/loaders";
import { ExpandedAccessLetter } from "./expanded-access-letter";
import { Card, SourceLink } from "./ui";

const STATUS_LABEL: Record<ExpandedAccessProgram["status"], { text: string; className: string }> = {
  available: { text: "Available", className: "bg-[#dff1e6] text-[#1d5b36] border-[#a9d8bb]" },
  "temporarily-unavailable": { text: "Temporarily not available", className: "bg-[#fff4d6] text-[#6b4e00] border-[#f0d58a]" },
  "approved-for-marketing": { text: "Now FDA-approved", className: "bg-[#e8eff8] text-[#1b4b8a] border-[#c3d4ea]" },
  "no-longer-available": { text: "No longer available", className: "bg-[#eceff3] text-[#2e3a4a] border-[#d3d9e2]" },
  other: { text: "Status not stated", className: "bg-[#eceff3] text-[#2e3a4a] border-[#d3d9e2]" },
};

function Programs({ programs, about }: { programs: ExpandedAccessProgram[]; about: string }) {
  if (programs.length === 0) return <p className="text-muted">No expanded-access programs are registered on ClinicalTrials.gov for {about}.</p>;
  const shown = programs.slice(0, 6);
  return (
    <ul className="space-y-2">
      {shown.map((p) => (
        <li key={p.nctId} className="rounded-lg border border-line bg-surface p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <SourceLink href={p.url}>{p.title}</SourceLink>
            <span className={clsx("shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold", STATUS_LABEL[p.status].className)}>{STATUS_LABEL[p.status].text}</span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {[p.sponsor, p.types.join(", "), p.nctId].filter(Boolean).join(" · ")}
          </p>
          {p.contacts.length > 0 && (
            <p className="mt-1 text-sm">
              {p.contacts.map((c) => [c.name, c.phone, c.email].filter(Boolean).join(" · ")).join(" | ")}
            </p>
          )}
        </li>
      ))}
      {programs.length > shown.length && <li className="text-sm text-muted">{programs.length - shown.length} more on ClinicalTrials.gov.</li>}
    </ul>
  );
}

/**
 * Shown when the use is off-label or the drug has no FDA label: what a physician can do, expanded-access programs,
 * FDA's steps and a request letter.
 */
export async function ExpandedAccessCard({ drug, condition }: { drug: string; condition?: string }) {
  const e = await loadEvidence(drug, condition);
  const offLabel = condition && (e.labelStatus.kind === "off-label" || e.labelStatus.kind === "limitation");
  // "No label" means openFDA answered and has none; if the lookup itself failed, the drug may well be approved.
  const lookupFailed = e.problems.some((p) => p.source.startsWith("openFDA"));
  const noLabel = !e.label && !lookupFailed;
  if (!offLabel && !noLabel) return null;
  const [forDrug, forCondition] = await Promise.all([
    noLabel ? expandedAccessPrograms({ drug: e.drug }).catch(() => []) : Promise.resolve([]),
    condition ? expandedAccessPrograms({ condition }).catch(() => []) : Promise.resolve([]),
  ]);
  return (
    <Card aria-labelledby="ea-heading">
      <h2 id="ea-heading" className="flex items-center gap-2 font-display text-lg font-bold">
        <KeyRound aria-hidden className="size-5 text-gold-text" /> Options when nothing is approved
      </h2>

      {offLabel && !noLabel && (
        <p className="mt-2">
          {e.drug} is FDA-approved for other uses. Physicians may prescribe it off-label when they judge it appropriate, and no FDA application is
          needed. Insurers often ask for a letter of medical necessity, which you can create on the Evidence tab.
        </p>
      )}
      {noLabel && (
        <p className="mt-2">
          No FDA label was found for {e.drug}, so it may be investigational (not yet approved). Investigational drugs can be reached through a clinical
          trial, FDA expanded access (also called compassionate use), or the Right to Try pathway.
        </p>
      )}

      {noLabel && (
        <section className="mt-4">
          <h3 className="mb-2 font-semibold">Expanded-access programs for {e.drug}</h3>
          <Programs programs={forDrug} about={e.drug} />
        </section>
      )}
      {condition && (
        <section className="mt-4">
          <h3 className="mb-2 font-semibold">Expanded-access programs for {condition}</h3>
          <Programs programs={forCondition} about={condition} />
        </section>
      )}

      <details className="mt-4 rounded-xl border border-line bg-cream/40 px-4 py-3">
        <summary className="font-semibold text-navy">How single-patient expanded access works (FDA)</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="mb-1 font-semibold">Non-emergency</h4>
            <ol className="list-decimal space-y-1 pl-5 text-[0.95rem]">
              {NON_EMERGENCY_STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
          <div>
            <h4 className="mb-1 font-semibold">Emergency</h4>
            <ol className="list-decimal space-y-1 pl-5 text-[0.95rem]">
              {EMERGENCY_STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        </div>
        <div className="mt-4">
          <h4 className="mb-1 font-semibold">Right to Try</h4>
          <ul className="list-disc space-y-1 pl-5 text-[0.95rem]">
            <li>
              <span className="font-medium">Patient: </span>
              {RIGHT_TO_TRY.patient}
            </li>
            <li>
              <span className="font-medium">Drug: </span>
              {RIGHT_TO_TRY.drug}
            </li>
            <li>{RIGHT_TO_TRY.note}</li>
          </ul>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <SourceLink href={FDA_EA_FORMS_URL}>FDA: how to submit a request</SourceLink>
          <SourceLink href={FORM_3926_GUIDANCE_URL}>Form FDA 3926 guidance</SourceLink>
          <SourceLink href={EREQUEST_URL}>Expanded Access eRequest</SourceLink>
          <SourceLink href={NAVIGATOR_DIRECTORY_URL}>Company expanded-access policies (Reagan-Udall Navigator)</SourceLink>
          <SourceLink href={FDA_RTT_URL}>FDA: Right to Try</SourceLink>
        </p>
        <p className="mt-2 text-xs text-muted">Steps summarized from FDA&apos;s pages, checked December 2026. Confirm the current process with FDA and the company.</p>
      </details>

      {condition && (noLabel || forCondition.some((p) => p.status === "available")) && (
        <div className="mt-4">
          <ExpandedAccessLetter drug={noLabel ? e.drug : ""} condition={condition} />
        </div>
      )}
    </Card>
  );
}
