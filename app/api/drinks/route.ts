import { NextResponse } from "next/server";
import type { DrinkCategoryId, DrinkPlace } from "../../lib/types";
import {
  USER_AGENT, addressFrom, bboxAround, deduplicate, distanceKm,
  geocode, isUnavailable, phoneFrom, readPoint, websiteFrom, type Point,
} from "../../lib/server/osm";
import { osmCandidates } from "../../lib/server/candidates";
import { drinkCategories, placeFeatures } from "../../lib/server/drinks";
import { OVERTURE_CODES, createMatcher, mergeOverture, overturePlaces, type OverturePlace } from "../../lib/server/overture";

type SearchRequest = {
  location?: string;
  coordinates?: { lat: number; lon: number } | null;
  radiusKm?: number;
  category?: DrinkCategoryId;
};

const CATEGORIES: DrinkCategoryId[] = ["pubs", "cocktails", "clubs", "wine", "alcohol-shops"];
const LABELS: Record<DrinkCategoryId, string> = {
  pubs: "Pub / piwiarnia",
  cocktails: "Bar",
  clubs: "Klub",
  wine: "Wino",
  "alcohol-shops": "Sklep alkoholowy",
};
const KIND_LABELS: Record<string, string> = {
  pub: "Pub", bar: "Bar", biergarten: "Ogródek piwny", restaurant: "Restauracja", cafe: "Kawiarnia", nightclub: "Klub",
  alcohol: "Sklep alkoholowy", wine: "Sklep z winem", beverages: "Sklep z napojami", convenience: "Sklep", supermarket: "Supermarket",
};

function isDrinkCategory(value: unknown): value is DrinkCategoryId {
  return CATEGORIES.includes(value as DrinkCategoryId);
}

function priceFrom(tags: Record<string, string>, category: DrinkCategoryId): Pick<DrinkPlace, "priceTier" | "priceSource"> {
  const match = `${tags.price ?? ""} ${tags.charge ?? ""}`.match(/\d+(?:[.,]\d+)?/);
  if (match) {
    const amount = Number(match[0].replace(",", "."));
    return { priceTier: amount <= 25 ? "$" : amount <= 50 ? "$$" : "$$$", priceSource: "osm" };
  }
  if (category === "alcohol-shops") return { priceTier: "$", priceSource: "estimate" };
  return { priceTier: category === "cocktails" || category === "wine" || category === "clubs" ? "$$$" : "$$", priceSource: "estimate" };
}

function isConvenience(place: Pick<DrinkPlace, "name">) {
  return /żabka|zabka/i.test(place.name);
}

function toPlace(id: string, tags: Record<string, string>, at: Point, origin: Point, radiusKm: number, category: DrinkCategoryId, source: DrinkPlace["source"]): DrinkPlace | null {
  const name = tags.name ?? tags.brand ?? tags.operator;
  if (!name || isUnavailable(tags)) return null;
  if (source === "OpenStreetMap" && !drinkCategories(tags).includes(category)) return null;
  const distance = distanceKm(origin.lat, origin.lon, at.lat, at.lon);
  if (distance > radiusKm * 1.05) return null;
  const kind = KIND_LABELS[tags.amenity ?? tags.shop ?? ""];
  return {
    id,
    name,
    cuisine: category,
    cuisineLabel: kind ?? LABELS[category],
    distanceKm: Number(distance.toFixed(2)),
    address: addressFrom(tags),
    score: 60 + (tags.opening_hours ? 12 : 0) + (websiteFrom(tags) ? 8 : 0) + (phoneFrom(tags) ? 6 : 0),
    latitude: at.lat,
    longitude: at.lon,
    openingHours: tags.opening_hours,
    phone: phoneFrom(tags),
    website: websiteFrom(tags),
    ...priceFrom(tags, category),
    source,
    features: placeFeatures(tags),
  };
}

async function searchOsm(point: Point, radiusKm: number, category: DrinkCategoryId) {
  const { rows, source, cacheHit } = await osmCandidates("drinks", point, radiusKm);
  const places = rows.flatMap(([id, lat, lon, tags]) => {
    const place = toPlace(`osm-${id}`, tags, { lat, lon }, point, radiusKm, category, "OpenStreetMap");
    return place ? [place] : [];
  });
  const findInOsm = createMatcher(rows.map(([, lat, lon, tags]) => ({ lat, lon, name: tags.name ?? tags.brand ?? "" })));
  return { places, source, cacheHit, findInOsm };
}

function fromOverture(place: OverturePlace, category: DrinkCategoryId): DrinkPlace {
  return {
    id: `ovt-${place.id}`,
    name: place.name,
    cuisine: category,
    cuisineLabel: LABELS[category],
    distanceKm: Number(place.distanceKm.toFixed(2)),
    address: place.address ?? "",
    score: 54 + (place.website ? 8 : 0) + (place.phone ? 6 : 0),
    latitude: place.lat,
    longitude: place.lon,
    phone: place.phone,
    website: place.website,
    ...priceFrom({}, category),
    source: "Overture",
  };
}

async function searchNominatim(point: Point, radiusKm: number, category: DrinkCategoryId) {
  const terms: Record<DrinkCategoryId, string> = { pubs: "pub", cocktails: "bar", clubs: "klub nocny", wine: "winiarnia", "alcohol-shops": "sklep alkoholowy" };
  const box = bboxAround(point, radiusKm * 1.1);
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", terms[category]);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "40");
  url.searchParams.set("bounded", "1");
  url.searchParams.set("extratags", "1");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "pl");
  url.searchParams.set("viewbox", `${box.west},${box.north},${box.east},${box.south}`);
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("nominatim_failed");
  const data = (await response.json()) as Array<{ osm_type?: string; osm_id?: number; place_id: number; name?: string; lat: string; lon: string; type?: string; extratags?: Record<string, string>; address?: Record<string, string> }>;
  return data.flatMap((item) => {
    const tags: Record<string, string> = { ...(item.extratags ?? {}), amenity: item.type ?? "bar", name: item.name ?? "" };
    if (item.address?.road) { tags["addr:street"] = item.address.road; if (item.address.house_number) tags["addr:housenumber"] = item.address.house_number; }
    const place = toPlace(`osm-${(item.osm_type ?? "n")[0]}${item.osm_id ?? item.place_id}`, tags, { lat: Number(item.lat), lon: Number(item.lon) }, point, radiusKm, category, "Nominatim");
    return place ? [place] : [];
  });
}

export async function POST(request: Request) {
  let body: SearchRequest;
  try {
    body = (await request.json()) as SearchRequest;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane wejściowe" }, { status: 400 });
  }

  const radiusKm = [1, 3, 5, 10].includes(Number(body.radiusKm)) ? Number(body.radiusKm) : 3;
  const category = isDrinkCategory(body.category) ? body.category : "pubs";
  const started = Date.now();

  let point: Point;
  try {
    point = readPoint(body.coordinates) ?? (await geocode(body.location?.trim() || "Warszawa"));
  } catch {
    return NextResponse.json({ results: [], demoMode: true });
  }

  let results: DrinkPlace[] = [];
  let source = "tiles";
  let failed = false;
  let partial = false;
  const extraPromise = overturePlaces(point, radiusKm, [OVERTURE_CODES[category]]).catch(() => [] as OverturePlace[]);
  try {
    const osm = await searchOsm(point, radiusKm, category);
    source = osm.source + (osm.cacheHit ? "-cache" : "");
    results = mergeOverture(osm.places, await extraPromise, (place) => (osm.findInOsm(place.lat, place.lon, place.name) ? null : fromOverture(place, category)));
  } catch {
    source = "nominatim";
    partial = true;
    try {
      results = await searchNominatim(point, radiusKm, category);
    } catch {
      failed = true;
    }
    results = mergeOverture(results, await extraPromise, (place) => fromOverture(place, category));
    if (results.length) failed = false;
  }

  const sorted = deduplicate(results).sort((a, b) => {
    if (category === "alcohol-shops" && isConvenience(a) !== isConvenience(b)) return isConvenience(a) ? 1 : -1;
    return a.distanceKm - b.distanceKm;
  });
  console.info(JSON.stringify({ event: "drinks-search", category, radiusKm, source, resultCount: sorted.length, ms: Date.now() - started }));
  return NextResponse.json({ results: sorted, demoMode: failed, partial });
}
