import { describe, expect, it } from "vitest";
import { bestCode, conditionFromCodeName, isIcd10Code } from "../sources/icd10";

describe("ICD-10-CM", () => {
  it("recognises code formats", () => {
    for (const c of ["E28.2", "e11", "M05.79", "F32.A", "S72.001A"]) expect(isIcd10Code(c)).toBe(true);
    for (const c of ["metformin", "E2", "28.2", "U07.1x2345"]) expect(isIcd10Code(c)).toBe(false);
  });

  it("picks the code whose name covers the condition with the fewest extra words", () => {
    const rows = [
      { code: "E28.2", name: "Polycystic ovarian syndrome" },
      { code: "E28.8", name: "Other ovarian dysfunction" },
      { code: "Q61.3", name: "Polycystic kidney, unspecified" },
    ];
    expect(bestCode("polycystic ovary syndrome", rows)?.best.code).toBe("E28.2");
    const dm = [
      { code: "E11.9", name: "Type 2 diabetes mellitus without complications" },
      { code: "E11.65", name: "Type 2 diabetes mellitus with hyperglycemia" },
      { code: "E10.9", name: "Type 1 diabetes mellitus without complications" },
    ];
    const m = bestCode("type 2 diabetes mellitus", dm);
    expect(m?.best.code).toBe("E11.9");
    expect(m?.others.map((o) => o.code)).toContain("E11.65");
    expect(m?.others.map((o) => o.code)).not.toContain("E10.9");
  });

  it("returns nothing rather than guess when no name covers the condition", () => {
    expect(bestCode("high cholesterol", [{ code: "E78.00", name: "Pure hypercholesterolemia, unspecified" }])).toBeNull();
  });

  it("turns a code's long name into a searchable condition", () => {
    expect(conditionFromCodeName("Type 2 diabetes mellitus without complications")).toBe("Type 2 diabetes mellitus");
    expect(conditionFromCodeName("Rheumatoid arthritis with rheumatoid factor of multiple sites without organ or systems involvement")).toBe("Rheumatoid arthritis");
    expect(conditionFromCodeName("Polycystic ovarian syndrome")).toBe("Polycystic ovarian syndrome");
  });
});
