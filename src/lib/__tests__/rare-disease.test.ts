import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseGeneticsIndex, parseOrphaAges, parseOrphaNames, parseOrphaPrevalence } from "../../../scripts/costs/parse-extra";
import { normalizeName, paragraphs } from "../rare-disease";

// Trimmed from the real Orphadata files (same element names and nesting).
const product1 = `<JDBOR><DisorderList count="2">
    <Disorder id="1">
      <OrphaCode>355</OrphaCode>
      <ExpertLink lang="en">http://www.orpha.net/consor/cgi-bin/OC_Exp.php?lng=en&amp;Expert=355</ExpertLink>
      <Name lang="en">Gaucher disease</Name>
      <SynonymList count="1">
        <Synonym lang="en">Glucocerebrosidase deficiency</Synonym>
      </SynonymList>
      <DisorderType id="21394">
        <Name lang="en">Disease</Name>
      </DisorderType>
      <DisorderGroup id="36547">
        <Name lang="en">Disorder</Name>
      </DisorderGroup>
      <ExternalReferenceList count="1">
        <ExternalReference id="9">
          <Source>ICD-10</Source>
          <Reference>E75.2</Reference>
        </ExternalReference>
      </ExternalReferenceList>
    </Disorder>
    <Disorder id="2">
      <OrphaCode>68367</OrphaCode>
      <ExpertLink lang="en">http://www.orpha.net/x</ExpertLink>
      <Name lang="en">Rare inborn errors of metabolism</Name>
      <DisorderType id="1">
        <Name lang="en">Category</Name>
      </DisorderType>
      <DisorderGroup id="36540">
        <Name lang="en">Group of disorders</Name>
      </DisorderGroup>
    </Disorder>
  </DisorderList></JDBOR>`;

const prev = `<JDBOR><DisorderList count="1">
    <Disorder id="1">
      <OrphaCode>355</OrphaCode>
      <PrevalenceList count="3">
        <Prevalence id="1">
          <PrevalenceType id="23697">
            <Name lang="en">Cases/families</Name>
          </PrevalenceType>
          <PrevalenceClass/>
          <ValMoy>40.0</ValMoy>
          <PrevalenceGeographic id="1">
            <Name lang="en">Worldwide</Name>
          </PrevalenceGeographic>
          <PrevalenceValidationStatus id="25958">
            <Name lang="en">Validated</Name>
          </PrevalenceValidationStatus>
        </Prevalence>
        <Prevalence id="2">
          <PrevalenceType id="23669">
            <Name lang="en">Point prevalence</Name>
          </PrevalenceType>
          <PrevalenceClass id="23745">
            <Name lang="en">1-9 / 100 000</Name>
          </PrevalenceClass>
          <PrevalenceGeographic id="2">
            <Name lang="en">Europe</Name>
          </PrevalenceGeographic>
          <PrevalenceValidationStatus id="25958">
            <Name lang="en">Validated</Name>
          </PrevalenceValidationStatus>
        </Prevalence>
        <Prevalence id="3">
          <PrevalenceType id="23669">
            <Name lang="en">Point prevalence</Name>
          </PrevalenceType>
          <PrevalenceClass id="1">
            <Name lang="en">1-5 / 10 000</Name>
          </PrevalenceClass>
          <PrevalenceGeographic id="3">
            <Name lang="en">Worldwide</Name>
          </PrevalenceGeographic>
          <PrevalenceValidationStatus id="2">
            <Name lang="en">Not yet validated</Name>
          </PrevalenceValidationStatus>
        </Prevalence>
      </PrevalenceList>
    </Disorder>
  </DisorderList></JDBOR>`;

const ages = `<JDBOR><DisorderList count="1">
    <Disorder id="1">
      <OrphaCode>355</OrphaCode>
      <AverageAgeOfOnsetList count="1">
        <AverageAgeOfOnset id="1">
          <Name lang="en">All ages</Name>
        </AverageAgeOfOnset>
      </AverageAgeOfOnsetList>
      <TypeOfInheritanceList count="1">
        <TypeOfInheritance id="23417">
          <Name lang="en">Autosomal recessive</Name>
        </TypeOfInheritance>
      </TypeOfInheritanceList>
    </Disorder>
  </DisorderList></JDBOR>`;

describe("Orphadata parsing", () => {
  it("keeps disorders (not groups) with synonyms, ICD-10 codes and an https Orphanet link", () => {
    const m = parseOrphaNames(product1);
    expect([...m.keys()]).toEqual(["355"]);
    expect(m.get("355")).toEqual({
      name: "Gaucher disease",
      synonyms: ["Glucocerebrosidase deficiency"],
      icd10: ["E75.2"],
      link: "https://www.orpha.net/consor/cgi-bin/OC_Exp.php?lng=en&Expert=355",
    });
  });

  it("prefers a validated point prevalence class over case counts and unvalidated figures", () => {
    expect(parseOrphaPrevalence(prev).get("355")).toBe("1-9 / 100 000 (Europe)");
  });

  it("reads onset and inheritance", () => {
    expect(parseOrphaAges(ages).get("355")).toEqual({ onset: ["All ages"], inheritance: ["Autosomal recessive"] });
  });
});

describe("MedlinePlus Genetics", () => {
  it("maps condition titles and other names to their page", () => {
    const xml = `<genetics_home_reference_topic_list><topic id="Conditions"><topics>
<topic><url>https://medlineplus.gov/genetics/condition/gaucher-disease</url><title>Gaucher disease</title><other_names><other_name>GBA deficiency</other_name></other_names></topic>
</topics></topic><topic id="Genes"><topics><topic><url>https://medlineplus.gov/genetics/gene/gba1</url><title>GBA1 gene</title></topic></topics></topic></genetics_home_reference_topic_list>`;
    expect(parseGeneticsIndex(xml)).toEqual({ "gaucher disease": "gaucher-disease", "gba deficiency": "gaucher-disease" });
  });

  it("turns the description HTML into plain paragraphs", () => {
    expect(paragraphs("<p>First <b>one</b>.</p><p>Second.</p><p>Third.</p><p>Fourth.</p>")).toEqual(["First one.", "Second.", "Third."]);
  });
});

describe("rare disease matching", () => {
  beforeAll(() => vi.stubEnv("VYNTHERA_DEMO_DATA", "1"));
  afterAll(() => vi.unstubAllEnvs());

  it("matches names and synonyms ignoring case, accents and punctuation", async () => {
    expect(normalizeName("Behçet's disease")).toBe("behcet disease");
    const { findRareDisorder } = await import("../rare-disease");
    expect((await findRareDisorder("gaucher disease"))?.orphaCode).toBe("355");
    expect((await findRareDisorder("Glucocerebrosidase deficiency"))?.name).toBe("Gaucher disease");
    expect(await findRareDisorder("type 2 diabetes mellitus")).toBeNull();
  });
});
