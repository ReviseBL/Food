/**
 * Shared helpers for the place search API routes: Overpass with hedged
 * mirrors, a small edge cache and OSM tag readers.
 */

export type Point = { lat: number; lon: number };

export type OverpassElement = {
  id: number;
  type?: "node" | "way" | "relation";
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export const USER_AGENT = "co-dzis-jemy/4.0 (+https://cojemy.reviselab.pl)";

// Some mirrors answer 200 with an HTML error page; those count as failures (JSON parse fails).
const OVERPASS_MIRRORS = [
  "https://lz4.overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];
/** Next mirror starts after this long without an answer, or right away when one fails. */
const MIRROR_STAGGER_MS = 2500;

export function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bboxAround(point: Point, radiusKm: number) {
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos((point.lat * Math.PI) / 180));
  return { south: point.lat - latDelta, west: point.lon - lonDelta, north: point.lat + latDelta, east: point.lon + lonDelta };
}

export function addressFrom(tags: Record<string, string>) {
  const street = tags["addr:street"] ?? tags["addr:place"];
  const number = tags["addr:housenumber"];
  return street ? [street, number].filter(Boolean).join(" ") : tags["addr:full"] ?? "";
}

export function phoneFrom(tags: Record<string, string>) {
  const raw = tags.phone ?? tags["contact:phone"] ?? tags.mobile ?? tags["contact:mobile"];
  return raw?.split(";")[0]?.trim() || undefined;
}

export function websiteFrom(tags: Record<string, string>) {
  const raw = (tags.website ?? tags["contact:website"] ?? tags.url ?? tags["contact:web"])?.split(";")[0]?.trim();
  if (!raw) return undefined;
  try {
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(normalized);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Places that are closed for good, private canteens or otherwise not for the public. */
export function isUnavailable(tags: Record<string, string>) {
  if (/^(private|no|customers_only|employees)$/i.test(tags.access ?? "")) return true;
  if (tags.opening_hours?.trim().toLowerCase() === "closed") return true;
  return Boolean(tags["disused:amenity"] || tags["was:amenity"] || tags.end_date);
}

export function normalizedKey(name: string, lat: number, lon: number) {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9ł]/g, "");
  return `${slug}-${lat.toFixed(3)}-${lon.toFixed(3)}`;
}

export function deduplicate<T extends { name: string; latitude: number; longitude: number; distanceKm: number }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = normalizedKey(item.name, item.latitude, item.longitude);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Runs an Overpass query on one mirror at a time, starting the next one if the current is slow or fails. */
export function overpass(query: string): Promise<OverpassElement[]> {
  const failures: string[] = [];
  const controllers = OVERPASS_MIRRORS.map(() => new AbortController());

  const attempt = async (index: number) => {
    const url = new URL(OVERPASS_MIRRORS[index]);
    url.searchParams.set("data", query);
    const signal = controllers[index].signal;
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok) throw new Error(`http_${response.status}`);
      const payload = (await response.json()) as { elements?: OverpassElement[]; remark?: string };
      // A timed-out query comes back as 200 with a remark and partial data.
      if (payload.remark && /runtime error|timed out|out of memory/i.test(payload.remark)) throw new Error("overpass_remark");
      return payload.elements ?? [];
    } catch (error) {
      if (!signal.aborted) failures.push(`${url.host}:${error instanceof Error ? error.message : "error"}`);
      throw error;
    }
  };

  return new Promise((resolve, reject) => {
    let launched = 0;
    let running = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => { settled = true; clearTimeout(timer); controllers.forEach((controller) => controller.abort()); };
    const launchNext = () => {
      if (settled || launched >= OVERPASS_MIRRORS.length) return;
      const index = launched++;
      running++;
      clearTimeout(timer);
      timer = setTimeout(launchNext, MIRROR_STAGGER_MS);
      attempt(index).then((elements) => {
        if (settled) return;
        finish();
        resolve(elements);
      }, () => {
        running--;
        if (settled) return;
        if (launched < OVERPASS_MIRRORS.length) launchNext();
        else if (running === 0) { finish(); reject(new Error(`overpass_failed:${failures.join(",")}`)); }
      });
    };
    launchNext();
  });
}

export function elementPoint(element: OverpassElement) {
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat: lat as number, lon: lon as number } : null;
}

type EdgeCache = { match(key: Request): Promise<Response | undefined>; put(key: Request, value: Response): Promise<void> };

function edgeCache(): EdgeCache | null {
  try {
    return (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default ?? null;
  } catch {
    return null;
  }
}

/**
 * Caches JSON results in the Cloudflare edge cache. Only successful results are stored,
 * so an Overpass outage is never cached. Silently does nothing outside Workers.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>, waitUntil?: (promise: Promise<unknown>) => void): Promise<{ value: T; hit: boolean }> {
  const cache = edgeCache();
  const request = new Request(`https://cache.cojemy.internal/${key}`);
  if (cache) {
    try {
      const hit = await cache.match(request);
      if (hit) return { value: (await hit.json()) as T, hit: true };
    } catch {
      // Cache is an optimisation only.
    }
  }
  const value = await load();
  if (cache) {
    const store = cache.put(request, new Response(JSON.stringify(value), {
      headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttlSeconds}` },
    })).catch(() => undefined);
    if (waitUntil) waitUntil(store); else await store;
  }
  return { value, hit: false };
}

export function cacheKeyPoint(point: Point) {
  // ~110 m grid: people in the same office share the cache.
  return `${point.lat.toFixed(3)},${point.lon.toFixed(3)}`;
}

/** One-off free-text geocoding (not autocomplete), allowed by the Nominatim policy. */
export async function geocode(location: string): Promise<Point> {
  const { value } = await cached(`geocode/v1/${encodeURIComponent(location.toLowerCase())}`, 7 * 24 * 3600, async () => {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", location);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("countrycodes", "pl");
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("geocoding_failed");
    const data = (await response.json()) as Array<{ lat: string; lon: string }>;
    if (!data[0]) throw new Error("location_not_found");
    return { lat: Number(data[0].lat), lon: Number(data[0].lon) };
  });
  return value;
}

export function readPoint(value: unknown): Point | null {
  const point = value as { lat?: unknown; lon?: unknown } | null;
  const lat = Number(point?.lat);
  const lon = Number(point?.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
