import { Dna, FlaskConical } from "lucide-react";
import { rareDiseaseCard } from "@/lib/rare-disease";
import { Card, SourceLink } from "./ui";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-cream/50 px-3 py-2">
      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** Shown under the summary when the condition is a rare disease: a summary on the page, with links for more. */
export async function RareDiseaseCard({ condition }: { condition?: string }) {
  const card = await rareDiseaseCard(condition);
  if (!card) return null;
  const { disorder: d, genetics: g, trials } = card;
  const inheritance = g?.inheritance.length ? g.inheritance : d.inheritance;
  return (
    <Card aria-labelledby="rare-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="rare-heading" className="flex items-center gap-2 font-display text-lg font-bold">
          <Dna aria-hidden className="size-5 text-gold-text" /> Rare disease: {d.name}
        </h2>
        <span className="rounded-full border border-[#cdb9ea] bg-[#ede5f7] px-2.5 py-0.5 text-sm font-medium text-[#4b2a7a]">Listed by Orphanet · ORPHA:{d.orphaCode}</span>
      </div>

      <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="How common">{d.prevalence ?? "Not reported"}</Fact>
        <Fact label="Usual age of onset">{d.onset.length ? d.onset.join(", ") : "Not reported"}</Fact>
        <Fact label="Inheritance">{inheritance.length ? inheritance.join(", ") : "Not reported"}</Fact>
        <Fact label="ICD-10">{d.icd10.length ? d.icd10.slice(0, 5).join(", ") : "Not mapped"}</Fact>
      </dl>

      {g && g.overview.length > 0 && (
        <div className="mt-4 space-y-2">
          <h3 className="font-semibold">Overview</h3>
          {g.overview.map((p) => (
            <p key={p.slice(0, 40)} className="text-[0.98rem] leading-relaxed">
              {p}
            </p>
          ))}
          <p className="text-sm text-muted">
            From <SourceLink href={g.url}>MedlinePlus Genetics</SourceLink> (US National Library of Medicine){g.updated ? `, updated ${g.updated}` : ""}.
          </p>
        </div>
      )}

      {g && g.genes.length > 0 && (
        <p className="mt-3">
          <span className="font-semibold">Related genes: </span>
          {g.genes.map((x, i) => (
            <span key={x.symbol}>
              {i > 0 && ", "}
              {x.url ? <SourceLink href={x.url}>{x.symbol}</SourceLink> : x.symbol}
            </span>
          ))}
        </p>
      )}

      {trials && (
        <p className="mt-3 flex items-center gap-2">
          <FlaskConical aria-hidden className="size-4 text-gold-text" />
          <span>
            <strong>{trials.count}</strong> {trials.count === 1 ? "study is" : "studies are"} recruiting for {d.name}.{" "}
            <SourceLink href={trials.url}>See them on ClinicalTrials.gov</SourceLink>
          </span>
        </p>
      )}

      {d.synonyms.length > 0 && (
        <p className="mt-3 text-[0.95rem] text-muted">
          <span className="font-medium text-ink">Also called: </span>
          {d.synonyms.slice(0, 6).join("; ")}
        </p>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <h3 className="mb-1 font-semibold">More information</h3>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
          <li>
            <SourceLink href={d.orphanetUrl}>Orphanet</SourceLink>
          </li>
          {g && (
            <li>
              <SourceLink href={g.url}>MedlinePlus Genetics</SourceLink>
            </li>
          )}
          <li>
            <SourceLink href="https://rarediseases.info.nih.gov/">NIH GARD</SourceLink>
          </li>
          <li>
            <SourceLink href="https://rarediseases.org/">NORD (patient organizations)</SourceLink>
          </li>
          <li>
            <SourceLink href="https://www.accessdata.fda.gov/scripts/opdlisting/oopd/">FDA orphan drug designations</SourceLink>
          </li>
        </ul>
        <p className="mt-2 text-xs text-muted">
          Prevalence, onset, inheritance and codes: Orphanet, via Orphadata (CC BY 4.0). Search GARD, NORD and the FDA database for the condition name.
        </p>
      </div>
    </Card>
  );
}
