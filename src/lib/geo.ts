import { readFile } from "node:fs/promises";
import path from "node:path";
import { isDemoMode } from "./http";

// Distances for "within N miles" search: ZIP code centre points from the Census ZCTA Gazetteer (weekly import into
// data/search/zip-centroids.json) and great-circle distance between them.

export type Point = { lat: number; lon: number };
export const RADII = [10, 25, 50, 100] as const;
export const DEFAULT_RADIUS = 25;

/** A few ZIP codes for demo mode and tests, where the imported file is not read. */
const DEMO_ZIPS: Record<string, [number, number]> = {
  "77030": [29.707, -95.401],
  "77070": [29.978, -95.58],
  "77087": [29.687, -95.302],
  "77004": [29.729, -95.365],
  "73301": [30.326, -97.771],
};

let centroids: Promise<Record<string, [number, number]>> | null = null;

export function loadZipCentroids(): Promise<Record<string, [number, number]>> {
  if (isDemoMode()) return Promise.resolve(DEMO_ZIPS);
  centroids ??= readFile(path.join(process.cwd(), "data", "search", "zip-centroids.json"), "utf8")
    .then((t) => (JSON.parse(t) as { zips: Record<string, [number, number]> }).zips)
    .catch(() => ({}));
  return centroids;
}

export async function zipPoint(zip: string | undefined): Promise<Point | null> {
  const z = zip?.match(/\d{5}/)?.[0];
  if (!z) return null;
  const p = (await loadZipCentroids())[z];
  return p ? { lat: p[0], lon: p[1] } : null;
}

/** The 5-digit ZIP in an address or "Houston, TX 77030-1234". */
export function zipIn(text: string | undefined): string | undefined {
  return text?.match(/\b(\d{5})(?:-\d{4})?\b(?!.*\b\d{5}\b)/)?.[1];
}

/** Great-circle (haversine) distance in miles. */
export function milesBetween(a: Point, b: Point): number {
  const r = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function cleanRadius(v: string | undefined): number | undefined {
  const n = Number(v);
  return (RADII as readonly number[]).includes(n) ? n : undefined;
}

/** The next wider radius, for searches that find too few clinicians nearby. */
export function widerRadius(r: number): number | undefined {
  return RADII.find((x) => x > r);
}

/** US states that share a land border (DC with MD and VA), so a radius search near a border looks across it. */
const NEIGHBORS: Record<string, string[]> = {
  AL: ["FL", "GA", "MS", "TN"], AK: [], AZ: ["CA", "CO", "NM", "NV", "UT"], AR: ["LA", "MO", "MS", "OK", "TN", "TX"],
  CA: ["AZ", "NV", "OR"], CO: ["AZ", "KS", "NE", "NM", "OK", "UT", "WY"], CT: ["MA", "NY", "RI"], DE: ["MD", "NJ", "PA"],
  DC: ["MD", "VA"], FL: ["AL", "GA"], GA: ["AL", "FL", "NC", "SC", "TN"], HI: [], ID: ["MT", "NV", "OR", "UT", "WA", "WY"],
  IL: ["IA", "IN", "KY", "MO", "WI"], IN: ["IL", "KY", "MI", "OH"], IA: ["IL", "MN", "MO", "NE", "SD", "WI"],
  KS: ["CO", "MO", "NE", "OK"], KY: ["IL", "IN", "MO", "OH", "TN", "VA", "WV"], LA: ["AR", "MS", "TX"], ME: ["NH"],
  MD: ["DC", "DE", "PA", "VA", "WV"], MA: ["CT", "NH", "NY", "RI", "VT"], MI: ["IN", "OH", "WI"], MN: ["IA", "ND", "SD", "WI"],
  MS: ["AL", "AR", "LA", "TN"], MO: ["AR", "IA", "IL", "KS", "KY", "NE", "OK", "TN"], MT: ["ID", "ND", "SD", "WY"],
  NE: ["CO", "IA", "KS", "MO", "SD", "WY"], NV: ["AZ", "CA", "ID", "OR", "UT"], NH: ["MA", "ME", "VT"], NJ: ["DE", "NY", "PA"],
  NM: ["AZ", "CO", "OK", "TX", "UT"], NY: ["CT", "MA", "NJ", "PA", "VT"], NC: ["GA", "SC", "TN", "VA"], ND: ["MN", "MT", "SD"],
  OH: ["IN", "KY", "MI", "PA", "WV"], OK: ["AR", "CO", "KS", "MO", "NM", "TX"], OR: ["CA", "ID", "NV", "WA"],
  PA: ["DE", "MD", "NJ", "NY", "OH", "WV"], RI: ["CT", "MA"], SC: ["GA", "NC"], SD: ["IA", "MN", "MT", "ND", "NE", "WY"],
  TN: ["AL", "AR", "GA", "KY", "MO", "MS", "NC", "VA"], TX: ["AR", "LA", "NM", "OK"], UT: ["AZ", "CO", "ID", "NM", "NV", "WY"],
  VT: ["MA", "NH", "NY"], VA: ["DC", "KY", "MD", "NC", "TN", "WV"], WA: ["ID", "OR"], WV: ["KY", "MD", "OH", "PA", "VA"],
  WI: ["IA", "IL", "MI", "MN"], WY: ["CO", "ID", "MT", "NE", "SD", "UT"], PR: [],
};

export function neighborStates(state: string): string[] {
  return NEIGHBORS[state] ?? [];
}
