import { NextResponse } from "next/server";
import type { CuisineId, Restaurant } from "../../lib/types";
import { CUISINE_RULES, detectCuisines } from "../../lib/server/cuisines";
import {
  USER_AGENT, addressFrom, bboxAround, deduplicate, delay, distanceKm,
  geocode, isUnavailable, phoneFrom, readPoint, websiteFrom, type Point,
} from "../../lib/server/osm";
import { osmCandidates } from "../../lib/server/candidates";
import { placeFeatures } from "../../lib/server/drinks";
import { OVERTURE_CODES, createMatcher, mergeOverture, overturePlaces, type OverturePlace } from "../../lib/server/overture";

type SearchRequest = {
  location?: string;
  coordinates?: { lat: number; lon: number } | null;
  radiusKm?: number;
  cuisines?: CuisineId[];
};

const CUISINES = Object.keys(CUISINE_RULES) as CuisineId[];
const LABELS: Record<CuisineId, string> = {
  pizza: "Pizza",
  american: "Burgery / amerykańska",
  italian: "Włoska",
  mexican: "Meksykańska",
  kebab: "Kebab",
  asian: "Azjatycka",
  japanese: "Japońska",
  vietnamese: "Wietnamska / tajska",
  indian: "Indyjska",
  georgian: "Gruzińska",
  polish: "Polska",
  vege: "Wege",
};
const AMENITY_LABELS: Record<string, string> = { fast_food: "fast food", cafe: "kawiarnia", food_court: "food court", pub: "pub", bar: "bar" };
const NOMINATIM_TERMS: Record<CuisineId, string[]> = {
  pizza: ["pizzeria", "pizza"],
  american: ["burger", "steakhouse"],
  italian: ["restauracja włoska", "trattoria"],
  mexican: ["restauracja meksykańska", "tacos"],
  japanese: ["sushi", "ramen"],
  vietnamese: ["restauracja wietnamska", "restauracja tajska"],
  kebab: ["kebab", "falafel"],
  asian: ["sushi", "restauracja azjatycka"],
  indian: ["restauracja indyjska", "curry"],
  georgian: ["restauracja gruzińska", "chinkali"],
  polish: ["restauracja polska", "bar mleczny"],
  vege: ["restauracja wegańska", "restauracja wegetariańska"],
};

function isCuisineId(value: unknown): value is CuisineId {
  return typeof value === "string" && CUISINES.includes(value as CuisineId);
}

function priceFrom(tags: Record<string, string>): Pick<Restaurant, "priceTier" | "priceSource"> {
  const level = tags["price:level"] ?? tags.price_level;
  if (level && /^[1-4]$/.test(level)) return { priceTier: level === "1" ? "$" : level === "2" ? "$$" : "$$$", priceSource: "osm" };
  const match = `${tags.price ?? ""} ${tags.charge ?? ""}`.match(/\d+(?:[.,]\d+)?/);
  if (match) {
    const amount = Number(match[0].replace(",", "."));
    return { priceTier: amount <= 35 ? "$" : amount <= 70 ? "$$" : "$$$", priceSource: "osm" };
  }
  const context = `${tags.amenity ?? ""} ${tags.cuisine ?? ""} ${tags.name ?? ""}`.toLowerCase();
  return {
    priceTier: /fast_food|kebab|food_court|bar mleczny/.test(context) ? "$" : /steak|fine_dining|seafood|sushi|omakase/.test(context) ? "$$$" : "$$",
    priceSource: "estimate",
  };
}

/** Higher for places with more useful data; distance stays the primary sort. */
function completeness(tags: Record<string, string>) {
  return 60 + (tags.opening_hours ? 12 : 0) + (websiteFrom(tags) ? 8 : 0) + (phoneFrom(tags) ? 6 : 0) + (addressFrom(tags) ? 6 : 0) + (tags.cuisine ? 6 : 0);
}

const ASIAN_SUBTYPES: CuisineId[] = ["japanese", "vietnamese"];

/** "Japońska" rather than "Azjatycka, japońska": the umbrella label adds nothing when a sub-type is known. */
function cuisineLabel(match: CuisineId, served: CuisineId[]) {
  const specific = served.filter((cuisine) => ASIAN_SUBTYPES.includes(cuisine));
  const shown = specific.length ? served.filter((cuisine) => cuisine !== "asian") : served;
  const lead = match === "asian" && specific.length ? specific[0] : match;
  return [LABELS[lead], ...shown.filter((cuisine) => cuisine !== lead).map((cuisine) => LABELS[cuisine].toLowerCase())].join(", ");
}

function toRestaurant(
  id: string, tags: Record<string, string>, at: Point, origin: Point, radiusKm: number, wanted: CuisineId[], source: Restaurant["source"],
  served: CuisineId[] = detectCuisines(tags),
): Restaurant | null {
  const name = tags.name ?? tags.brand ?? tags.operator;
  if (!name || isUnavailable(tags)) return null;
  const match = wanted.find((cuisine) => served.includes(cuisine));
  if (!match) return null;
  const distance = distanceKm(origin.lat, origin.lon, at.lat, at.lon);
  if (distance > radiusKm * 1.05) return null;
  const kind = AMENITY_LABELS[tags.amenity ?? ""];
  return {
    id,
    name,
    cuisine: match,
    cuisineLabel: cuisineLabel(match, served) + (kind ? ` · ${kind}` : ""),
    distanceKm: Number(distance.toFixed(2)),
    address: addressFrom(tags),
    score: completeness(tags),
    latitude: at.lat,
    longitude: at.lon,
    openingHours: tags.opening_hours,
    phone: phoneFrom(tags),
    website: websiteFrom(tags),
    ...priceFrom(tags),
    source,
  };
}

function cuisinesFromCodes(codes: string) {
  return CUISINES.filter((cuisine) => codes.includes(OVERTURE_CODES[cuisine]));
}

/**
 * OSM places, classified by their own tags. About 40% of places in OSM have no cuisine
 * at all; for those the same place in Overture (similar name within 150 m) supplies it.
 */
async function searchOsm(point: Point, radiusKm: number, cuisines: CuisineId[], overture: OverturePlace[]) {
  const { rows, source, cacheHit } = await osmCandidates("food", point, radiusKm);
  const findInOverture = createMatcher(overture);
  let classifiedByOverture = 0;
  const places = rows.flatMap(([id, lat, lon, tags]) => {
    let served = detectCuisines(tags);
    if (!served.length) {
      const twin = findInOverture(lat, lon, tags.name ?? tags.brand ?? "");
      if (twin) {
        served = cuisinesFromCodes(twin.codes);
        if (served.length) classifiedByOverture++;
      }
    }
    const place = toRestaurant(`osm-${id}`, tags, { lat, lon }, point, radiusKm, cuisines, "OpenStreetMap", served);
    return place ? [{ ...place, features: placeFeatures(tags) }] : [];
  });
  // OSM is curated: an Overture place that is the same as any OSM place (even one of
  // another cuisine) is never added as a separate result.
  const findInOsm = createMatcher(rows.map(([, lat, lon, tags]) => ({ lat, lon, name: tags.name ?? tags.brand ?? "" })));
  return { places, source, cacheHit, classifiedByOverture, findInOsm };
}

function fromOverture(place: OverturePlace, wanted: CuisineId[]): Restaurant | null {
  const served = cuisinesFromCodes(place.codes);
  const match = wanted.find((cuisine) => served.includes(cuisine));
  if (!match) return null;
  return {
    id: `ovt-${place.id}`,
    name: place.name,
    cuisine: match,
    cuisineLabel: cuisineLabel(match, served),
    distanceKm: Number(place.distanceKm.toFixed(2)),
    address: place.address ?? "",
    score: 54 + (place.website ? 8 : 0) + (place.phone ? 6 : 0) + (place.address ? 6 : 0),
    latitude: place.lat,
    longitude: place.lon,
    phone: place.phone,
    website: place.website,
    ...priceFrom({ amenity: "restaurant", cuisine: match, name: place.name }),
    source: "Overture",
  };
}

function overtureFor(point: Point, radiusKm: number, cuisines: CuisineId[]) {
  return overturePlaces(point, radiusKm, cuisines.map((cuisine) => OVERTURE_CODES[cuisine])).catch(() => [] as OverturePlace[]);
}

function wantedBy(cuisines: CuisineId[]) {
  return (place: OverturePlace) => cuisines.some((cuisine) => place.codes.includes(OVERTURE_CODES[cuisine]));
}

async function searchNominatim(point: Point, radiusKm: number, cuisines: CuisineId[]) {
  const box = bboxAround(point, radiusKm * 1.1);
  const results: Restaurant[] = [];
  let ok = 0;
  const terms = cuisines.flatMap((cuisine) => NOMINATIM_TERMS[cuisine].map((term) => [cuisine, term] as const)).slice(0, 4);
  for (const [index, [cuisine, term]] of terms.entries()) {
    if (index > 0) await delay(1100); // Nominatim policy: max 1 request per second.
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("q", term);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "40");
      url.searchParams.set("bounded", "1");
      url.searchParams.set("extratags", "1");
      url.searchParams.set("namedetails", "1");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("accept-language", "pl");
      url.searchParams.set("viewbox", `${box.west},${box.north},${box.east},${box.south}`);
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) continue;
      ok += 1;
      const data = (await response.json()) as Array<{ osm_type?: string; osm_id?: number; place_id: number; name?: string; lat: string; lon: string; type?: string; extratags?: Record<string, string>; address?: Record<string, string> }>;
      for (const item of data) {
        const tags: Record<string, string> = { ...(item.extratags ?? {}), amenity: item.type ?? "restaurant", name: item.name ?? "" };
        if (item.address?.road) { tags["addr:street"] = item.address.road; if (item.address.house_number) tags["addr:housenumber"] = item.address.house_number; }
        // Search term implies the cuisine when the place has no better data.
        if (!detectCuisines(tags).length) tags.cuisine = CUISINE_RULES[cuisine].tags[0];
        const place = toRestaurant(`osm-${(item.osm_type ?? "n")[0]}${item.osm_id ?? item.place_id}`, tags, { lat: Number(item.lat), lon: Number(item.lon) }, point, radiusKm, cuisines, "Nominatim");
        if (place) results.push(place);
      }
    } catch {
      // Try the next term.
    }
  }
  if (!ok) throw new Error("nominatim_failed");
  return results;
}

async function searchWikidata(point: Point, radiusKm: number, cuisines: CuisineId[]) {
  const sparql = `SELECT DISTINCT ?item ?itemLabel ?location ?cuisineLabel ?website WHERE { VALUES ?kind { wd:Q11707 wd:Q1311064 wd:Q30022 } ?item wdt:P31 ?kind; wdt:P625 ?location. OPTIONAL { ?item wdt:P2012 ?cuisine. } OPTIONAL { ?item wdt:P856 ?website. } SERVICE wikibase:around { ?item wdt:P625 ?location. bd:serviceParam wikibase:center "Point(${point.lon} ${point.lat})"^^geo:wktLiteral; bd:serviceParam wikibase:radius "${radiusKm}". } SERVICE wikibase:label { bd:serviceParam wikibase:language "pl,en". } } LIMIT 200`;
  const url = new URL("https://query.wikidata.org/sparql");
  url.searchParams.set("query", sparql);
  url.searchParams.set("format", "json");
  const response = await fetch(url, { headers: { Accept: "application/sparql-results+json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("wikidata_failed");
  const payload = (await response.json()) as { results?: { bindings?: Array<Record<string, { value: string }>> } };
  return (payload.results?.bindings ?? []).flatMap((binding) => {
    const match = binding.location?.value?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    if (!match || !binding.itemLabel?.value) return [];
    const tags = { name: binding.itemLabel.value, cuisine: (binding.cuisineLabel?.value ?? "").toLowerCase().replace(/ cuisine$/, ""), website: binding.website?.value ?? "" };
    const qid = binding.item?.value?.split("/").pop() ?? tags.name;
    const place = toRestaurant(`wikidata-${qid}`, tags, { lat: Number(match[2]), lon: Number(match[1]) }, point, radiusKm, cuisines, "Wikidata");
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
  const cuisines = [...new Set((body.cuisines ?? []).filter(isCuisineId))].slice(0, 4);
  if (!cuisines.length) cuisines.push("pizza");
  const started = Date.now();

  let point: Point;
  try {
    point = readPoint(body.coordinates) ?? (await geocode(body.location?.trim() || "Warszawa"));
  } catch {
    return NextResponse.json({ results: [], demoMode: true, sources: [] });
  }

  try {
    // Every food category: needed to classify OSM places that have no cuisine tag.
    const overtureAll = await overtureFor(point, radiusKm, CUISINES);
    const osm = await searchOsm(point, radiusKm, cuisines, overtureAll);
    const results = deduplicate(mergeOverture(osm.places, overtureAll.filter(wantedBy(cuisines)), (place) => (osm.findInOsm(place.lat, place.lon, place.name) ? null : fromOverture(place, cuisines))));
    const overtureCount = results.filter((place) => place.source === "Overture").length;
    console.info(JSON.stringify({ event: "restaurant-search", cuisines, radiusKm, source: osm.source, cacheHit: osm.cacheHit, overtureCount, classifiedByOverture: osm.classifiedByOverture, resultCount: results.length, ms: Date.now() - started }));
    return NextResponse.json({ results, demoMode: false, sources: overtureCount ? ["OpenStreetMap", "Overture"] : ["OpenStreetMap"] });
  } catch (error) {
    // No local OSM copy and Overpass is down: fall back to slower, less complete sources.
    const [extra, ...fallbacks] = await Promise.all([
      overtureFor(point, radiusKm, cuisines),
      ...[searchNominatim(point, radiusKm, cuisines), searchWikidata(point, radiusKm, cuisines)].map((search) => search.then(
        (value) => ({ status: "fulfilled" as const, value }),
        () => ({ status: "rejected" as const, value: [] as Restaurant[] }),
      )),
    ]);
    const base = deduplicate(fallbacks.flatMap((result) => result.value));
    const results = deduplicate(mergeOverture(base, extra, (place) => fromOverture(place, cuisines)));
    const sources = [...fallbacks.flatMap((result, index) => (result.status === "fulfilled" ? [["Nominatim", "Wikidata"][index]] : [])), ...(extra.length ? ["Overture"] : [])];
    console.info(JSON.stringify({ event: "restaurant-search", cuisines, radiusKm, source: "fallback", overpassError: error instanceof Error ? error.message : String(error), sources, resultCount: results.length, ms: Date.now() - started }));
    return NextResponse.json({ results, partial: true, demoMode: !results.length && fallbacks.every((result) => result.status === "rejected"), sources });
  }
}
