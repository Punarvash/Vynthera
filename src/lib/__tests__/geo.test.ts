import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanRadius, milesBetween, neighborStates, widerRadius, zipIn } from "../geo";
import { parseZctaGazetteer } from "../../../scripts/costs/parse-extra";

describe("distance", () => {
  it("measures great-circle miles", () => {
    // Houston (77030) to Austin (73301): about 145 miles in a straight line.
    const d = milesBetween({ lat: 29.707, lon: -95.401 }, { lat: 30.326, lon: -97.771 });
    expect(d).toBeGreaterThan(140);
    expect(d).toBeLessThan(150);
    expect(milesBetween({ lat: 29.7, lon: -95.4 }, { lat: 29.7, lon: -95.4 })).toBe(0);
  });

  it("reads the ZIP from an address, not a street number", () => {
    expect(zipIn("12015 Louetta Rd, Suite 200, Houston, TX 77070-1148")).toBe("77070");
    expect(zipIn("Houston, TX 77030")).toBe("77030");
    expect(zipIn("No zip here")).toBeUndefined();
  });

  it("accepts only the offered radii and widens step by step", () => {
    expect(cleanRadius("25")).toBe(25);
    expect(cleanRadius("30")).toBeUndefined();
    expect(widerRadius(25)).toBe(50);
    expect(widerRadius(100)).toBeUndefined();
  });

  it("knows which states share a border", () => {
    expect(neighborStates("RI")).toEqual(["CT", "MA"]);
    expect(neighborStates("DC")).toEqual(["MD", "VA"]);
    expect(neighborStates("HI")).toEqual([]);
    // Borders go both ways.
    for (const [a, list] of Object.entries({ TX: neighborStates("TX"), MO: neighborStates("MO"), VA: neighborStates("VA") }))
      for (const b of list) expect(neighborStates(b)).toContain(a);
  });
});

describe("nearby clinicians", () => {
  beforeAll(() => vi.stubEnv("VYNTHERA_DEMO_DATA", "1"));
  afterAll(() => vi.unstubAllEnvs());

  it("keeps clinicians within the radius in experience order, widening when too few are close", async () => {
    const { nearby, searchStates } = await import("../specialists");
    const origin = { lat: 29.707, lon: -95.401 }; // 77030
    const list = [
      { provider: { npi: "1", zip: "77070" } }, // about 21 miles
      { provider: { npi: "2", zip: "77004" } }, // about 3 miles
      { provider: { npi: "3", zip: "73301" } }, // Austin, about 145 miles
      { provider: { npi: "4", zip: "99999" } }, // unknown ZIP: left out
    ] as unknown as Parameters<typeof nearby>[0];
    const r = await nearby(list, origin, 10, 1);
    expect(r.radius).toBe(10);
    expect(r.items.map((x) => x.provider?.npi)).toEqual(["2"]);
    const wide = await nearby(list, origin, 10, 2);
    expect(wide.radius).toBe(25);
    expect(wide.items.map((x) => x.provider?.npi)).toEqual(["1", "2"]);
    expect(searchStates("TX", 25)).toEqual(["TX"]);
    expect(searchStates("TX", 50)).toEqual(["TX", "AR", "LA", "NM", "OK"]);
  });
});

describe("Census ZIP centroid file", () => {
  it("parses the Gazetteer columns, including the padded longitude header", () => {
    const lines = [
      "GEOID\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG                                                                                                               ",
      "77030\t4321\t0\t1.6\t0\t29.707135\t-95.401346",
      "00601\t166659789\t799296\t64.348\t0.309\t18.180555\t-66.749961",
      "bad\tx",
    ];
    expect(parseZctaGazetteer(lines)).toEqual({ "77030": [29.707, -95.401], "00601": [18.181, -66.75] });
  });
});
