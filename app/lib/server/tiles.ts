/**
 * Loads pre-built data tiles from the Worker's static assets (public/…), with a small
 * per-isolate memo. Returns null when the dataset has not been built yet.
 */
import { bboxAround, type Point } from "./osm";

type AssetsBinding = { fetch(request: Request): Promise<Response> };

const memo = new Map<string, Promise<unknown[]>>();
const metaMemo = new Map<string, Promise<boolean>>();

async function assets(): Promise<AssetsBinding | null> {
  try {
    const { env } = (await import("cloudflare:workers")) as unknown as { env: { ASSETS?: AssetsBinding } };
    return env.ASSETS ?? null;
  } catch {
    return null;
  }
}

function remember<T>(map: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  let pending = map.get(key);
  if (!pending) {
    pending = load();
    map.set(key, pending);
    if (map.size > 600) map.delete(map.keys().next().value as string);
  }
  return pending;
}

/** Tile keys covering the search circle for a grid of `cellsPerDegree` cells per degree. */
export function tileKeys(point: Point, radiusKm: number, cellsPerDegree: number) {
  const box = bboxAround(point, radiusKm);
  const keys: string[] = [];
  for (let y = Math.floor(box.south * cellsPerDegree); y <= Math.floor(box.north * cellsPerDegree); y++) {
    for (let x = Math.floor(box.west * cellsPerDegree); x <= Math.floor(box.east * cellsPerDegree); x++) keys.push(`${y}_${x}`);
  }
  return keys;
}

/**
 * Rows from every tile around the point, or null if the dataset (its meta.json) is missing.
 * A missing tile inside an existing dataset simply means "no places there".
 */
export async function loadTiles<Row>(dataset: string, point: Point, radiusKm: number, cellsPerDegree: number): Promise<Row[] | null> {
  const binding = await assets();
  if (!binding) return null;
  const exists = await remember(metaMemo, dataset, () => binding.fetch(new Request(`https://assets.local/${dataset}/meta.json`))
    .then((response) => response.ok)
    .catch(() => false));
  if (!exists) {
    metaMemo.delete(dataset); // re-check on a later request (e.g. after the first import)
    return null;
  }
  const keys = tileKeys(point, radiusKm, cellsPerDegree);
  if (keys.length > 120) return null;
  const tiles = await Promise.all(keys.map((key) => remember(memo, `${dataset}/${key}`, () => binding.fetch(new Request(`https://assets.local/${dataset}/t/${key}.json`))
    .then((response) => (response.ok ? (response.json() as Promise<unknown[]>) : []))
    .catch(() => []))));
  return tiles.flat() as Row[];
}
