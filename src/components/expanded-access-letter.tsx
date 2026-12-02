"use client";

import { useState } from "react";
import { requestLetter, type RequestLetterFields } from "@/lib/expanded-access-letter";
import { CopyTextButton } from "./copy-text";
import { Button } from "./ui";

const EMPTY: RequestLetterFields = { physicianName: "", credentials: "MD", practice: "", phone: "", email: "", patientSummary: "", priorTreatments: "", rationale: "", urgent: false };

const field = "w-full rounded-lg border border-[#b7c2d1] bg-surface px-3 py-2 focus:border-gold focus:ring-4 focus:ring-sky/30 focus-visible:outline-none";

/** A request to the company for the drug and a Letter of Authorization. Everything typed stays in this browser. */
export function ExpandedAccessLetter({ drug, condition }: { drug: string; condition: string }) {
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState(drug);
  const [f, setF] = useState<RequestLetterFields>(EMPTY);
  const [letter, setLetter] = useState("");
  const set = (k: keyof RequestLetterFields, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Write a request to the company
      </Button>
    );
  }
  return (
    <form
      className="mt-2 space-y-3 rounded-xl border border-line bg-cream/40 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setLetter(requestLetter(product || drug, condition, f, new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })));
      }}
    >
      <p className="text-sm text-muted">Do not enter the patient&apos;s name or other identifiers. Nothing you type leaves this browser.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block font-semibold">Drug requested</span>
          <input className={field} value={product} onChange={(e) => setProduct(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Your name</span>
          <input className={field} value={f.physicianName} onChange={(e) => set("physicianName", e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Credentials</span>
          <input className={field} value={f.credentials} onChange={(e) => set("credentials", e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Practice</span>
          <input className={field} value={f.practice} onChange={(e) => set("practice", e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Phone</span>
          <input className={field} value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Email</span>
          <input className={field} value={f.email} onChange={(e) => set("email", e.target.value)} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block font-semibold">Patient summary (no identifiers)</span>
        <textarea className={field} rows={2} value={f.patientSummary} onChange={(e) => set("patientSummary", e.target.value)} placeholder="Age range, diagnosis, severity, key results" />
      </label>
      <label className="block">
        <span className="mb-1 block font-semibold">Treatments already tried</span>
        <textarea className={field} rows={2} value={f.priorTreatments} onChange={(e) => set("priorTreatments", e.target.value)} />
      </label>
      <label className="block">
        <span className="mb-1 block font-semibold">Why this drug</span>
        <textarea className={field} rows={2} value={f.rationale} onChange={(e) => set("rationale", e.target.value)} placeholder="Clinical rationale and supporting evidence" />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={f.urgent} onChange={(e) => set("urgent", e.target.checked)} /> Urgent (may need emergency authorization)
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Create letter</Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setF(EMPTY);
            setLetter("");
          }}
        >
          Clear
        </Button>
      </div>
      {letter && (
        <div className="space-y-2">
          <textarea className={`${field} font-serif text-[1.02rem] leading-relaxed`} rows={18} value={letter} onChange={(e) => setLetter(e.target.value)} aria-label="Request letter" />
          <CopyTextButton text={letter} label="Copy letter" />
        </div>
      )}
    </form>
  );
}
