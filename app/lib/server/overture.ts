/**
 * Overture Maps places, pre-built into static tiles by scripts/overture/build_tiles.py
 * and served from the Worker's static assets. Used to fill gaps in OpenStreetMap.
 */
import type { CuisineId, DrinkCategoryId, Place } from "../types";
import { bboxAround, distanceKm, type Point } from "./osm";

type Row = [id: string, name: string, lat: number, lon: number, codes: string, website: string | null, phone: string | null, address: string | null, confidence: number];

export type OverturePlace = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  codes: string;
  website?: string;
  phone?: string;
  address?: string;
  confidence: number;
  distanceKm: number;
};

export const OVERTURE_CODES: Record<CuisineId | DrinkCategoryId, string> = {
  pizza: "P", american: "A", italian: "I", kebab: "K", asian: "S", indian: "N", georgian: "G", polish: "L", vege: "V",
  pubs: "B", cocktails: "C", wine: "W", "alcohol-shops": "X",
};

const TILE_PATH = "/overture/v1/t";
const tileMemo = new Map<string, Promise<Row[]>>();

type AssetsBinding = { fetch(request: Request): Promise<Response> };

async function assets(): Promise<AssetsBinding | null> {
  try {
    const { env } = (await import("cloudflare:workers")) as unknown as { env: { ASSETS?: AssetsBinding } };
    return env.ASSETS ?? null;
  } catch {
    return null;
  }
}

async function loadTile(binding: AssetsBinding, key: string): Promise<Row[]> {
  let pending = tileMemo.get(key);
  if (!pending) {
    pending = binding.fetch(new Request(`https://assets.local${TILE_PATH}/${key}.json`))
      .then((response) => (response.ok ? (response.json() as Promise<Row[]>) : []))
      .catch(() => []);
    tileMemo.set(key, pending);
    if (tileMemo.size > 400) tileMemo.delete(tileMemo.keys().next().value as string);
  }
  return pending;
}

/** Overture places within the radius that belong to any of the requested categories. */
export async function overturePlaces(point: Point, radiusKm: number, codes: string[], minConfidence = 0.6): Promise<OverturePlace[]> {
  const binding = await assets();
  if (!binding) return [];
  const box = bboxAround(point, radiusKm);
  const keys: string[] = [];
  for (let lat10 = Math.floor(box.south * 10); lat10 <= Math.floor(box.north * 10); lat10++) {
    for (let lon10 = Math.floor(box.west * 10); lon10 <= Math.floor(box.east * 10); lon10++) keys.push(`${lat10}_${lon10}`);
  }
  if (keys.length > 40) return [];
  const tiles = await Promise.all(keys.map((key) => loadTile(binding, key)));
  return tiles.flat().flatMap(([id, name, lat, lon, rowCodes, website, phone, address, confidence]) => {
    if (confidence < minConfidence || !codes.some((code) => rowCodes.includes(code))) return [];
    const distance = distanceKm(point.lat, point.lon, lat, lon);
    if (distance > radiusKm * 1.05) return [];
    return [{ id, name, lat, lon, codes: rowCodes, website: website ?? undefined, phone: phone ?? undefined, address: address ?? undefined, confidence, distanceKm: distance }];
  });
}

const GENERIC_WORDS = /\b(restauracja|restaurant|pizzeria|pizza|bar|pub|bistro|kebab|sushi|cafe|kawiarnia|caffe|grill|kuchnia|food|and|i|the|na|w|u|pod)\b/g;

function normalizeName(name: string) {
  return name.toLowerCase().replace(/ł/g, "l").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(GENERIC_WORDS, " ").replace(/\s+/g, " ").trim();
}

function trigrams(value: string) {
  const padded = `  ${value} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

export function sameName(a: string, b: string) {
  const left = normalizeName(a);
  const right = normalizeName(b);
  if (!left || !right) return a.trim().toLowerCase() === b.trim().toLowerCase();
  if (left === right) return true;
  if (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left))) return true;
  const x = trigrams(left);
  const y = trigrams(right);
  let shared = 0;
  x.forEach((gram) => { if (y.has(gram)) shared++; });
  return shared / (x.size + y.size - shared) >= 0.45;
}

/**
 * Adds Overture places missing from OSM. A place counts as the same when a similarly
 * named OSM place is within 150 m; then OSM keeps priority and only gains a missing
 * website or phone number.
 */
export function mergeOverture<T extends Place>(osm: T[], extra: OverturePlace[], build: (place: OverturePlace) => T | null): T[] {
  const merged = osm.map((place) => ({ ...place }));
  for (const candidate of extra) {
    const match = merged.find((place) => distanceKm(place.latitude, place.longitude, candidate.lat, candidate.lon) <= 0.15 && sameName(place.name, candidate.name));
    if (match) {
      if (!match.website && candidate.website) match.website = candidate.website;
      if (!match.phone && candidate.phone) match.phone = candidate.phone;
      if (!match.address && candidate.address) match.address = candidate.address;
      continue;
    }
    const built = build(candidate);
    if (built) merged.push(built);
  }
  return merged;
}
