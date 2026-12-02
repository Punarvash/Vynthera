import { CheckCircle2, CircleAlert, CircleDashed, Flag } from "lucide-react";
import clsx from "clsx";
import { reportErrorUrl, type Claim, type Confidence } from "@/lib/claims";
import { SourceLink } from "./ui";

const CONFIDENCE: Record<Confidence, { label: string; className: string; help: string }> = {
  high: { label: "High confidence", className: "bg-[#dff1e6] text-[#1d5b36] border-[#a9d8bb]", help: "Read directly from the source." },
  medium: { label: "Medium confidence", className: "bg-[#fff4d6] text-[#6b4e00] border-[#f0d58a]", help: "Inferred by a rule; check the source if it matters." },
  low: { label: "Low confidence", className: "bg-[#fbe3e1] text-[#8a1c12] border-[#efb1aa]", help: "Proposed by AI and checked against the source text." },
};

function CheckLine({ check }: { check: Claim["check"] }) {
  if (check === "passed")
    return (
      <span className="inline-flex items-center gap-1 text-sm text-[#1d5b36]">
        <CheckCircle2 aria-hidden className="size-4" /> Quote found in the source
      </span>
    );
  if (check === "failed")
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#8a1c12]">
        <CircleAlert aria-hidden className="size-4" /> Quote not found in the current source: verify before relying on it
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted">
      <CircleDashed aria-hidden className="size-4" /> No quote to check for this kind of fact
    </span>
  );
}

/** "How we got this": each fact on the card with its source, quote, rule, confidence and automatic check. */
export function ClaimsPanel({ claims, drug, condition }: { claims: Claim[]; drug: string; condition?: string }) {
  if (claims.length === 0) return null;
  const failed = claims.filter((c) => c.check === "failed").length;
  return (
    <details className="mt-4 rounded-xl border border-line bg-cream/50 px-4 py-3">
      <summary className="font-semibold text-navy">
        How we got this <span className="font-normal text-muted">· {claims.length} facts, each with its source{failed ? ` · ${failed} need checking` : ""}</span>
      </summary>
      <ol className="mt-3 space-y-3">
        {claims.map((c) => (
          <li key={c.id} className="rounded-lg border border-line bg-surface p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate">{c.topic}</p>
              <span title={CONFIDENCE[c.confidence].help} className={clsx("rounded-full border px-2 py-0.5 text-xs font-semibold", CONFIDENCE[c.confidence].className)}>
                {CONFIDENCE[c.confidence].label}
              </span>
            </div>
            <p className="mt-1">{c.statement}</p>
            {c.quote && <blockquote className="mt-2 border-l-4 border-sky bg-cream/60 px-3 py-2 text-[0.95rem] italic text-ink">&ldquo;{c.quote}&rdquo;</blockquote>}
            <p className="mt-2 text-[0.95rem] text-muted">
              <span className="font-medium text-ink">Rule: </span>
              {c.rule}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-sm">
                {c.source.url ? <SourceLink href={c.source.url}>{c.source.name}</SourceLink> : c.source.name}
                {c.source.date ? <span className="text-muted"> · {c.source.date}</span> : null}
              </p>
              <CheckLine check={c.check} />
            </div>
            <p className="mt-2 text-sm">
              <a
                href={reportErrorUrl(c, drug, condition)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#8a1c12] underline decoration-[#efb1aa] underline-offset-[3px]"
              >
                <Flag aria-hidden className="size-3.5" /> Report an error
                <span className="sr-only">(opens a public GitHub form in a new tab)</span>
              </a>
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted">
        Facts are checked automatically against their sources each time the page loads. Error reports open a public form on GitHub; never include patient
        information.
      </p>
    </details>
  );
}
