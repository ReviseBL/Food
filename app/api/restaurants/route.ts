import { NextResponse } from "next/server";
import type { CuisineId, Restaurant } from "../../lib/types";
import { CUISINE_RULES, detectCuisines, overpassPatterns } from "../../lib/server/cuisines";
import {
  USER_AGENT, addressFrom, bboxAround, cacheKeyPoint, cached, deduplicate, delay, distanceKm, elementPoint,
  geocode, isUnavailable, overpass, phoneFrom, readPoint, websiteFrom, type Point,
} from "../../lib/server/osm";
import { OVERTURE_CODES, mergeOverture, overturePlaces, type OverturePlace } from "../../lib/server/overture";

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
  kebab: "Kebab",
  asian: "Azjatycka",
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
  kebab: ["kebab", "falafel"],
  asian: ["sushi", "restauracja azjatycka"],
  indian: ["restauracja indyjska", "curry"],
  georgian: ["restauracja gruzińska", "chinkali"],
  polish: ["restauracja polska", "bar mleczny"],
  vege: ["restauracja wegańska", "restauracja wegetariańska"],
};
const CACHE_TTL = 12 * 3600;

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

function toRestaurant(
  id: string, tags: Record<string, string>, at: Point, origin: Point, radiusKm: number, wanted: CuisineId[], source: Restaurant["source"],
): Restaurant | null {
  const name = tags.name ?? tags.brand ?? tags.operator;
  if (!name || isUnavailable(tags)) return null;
  const served = detectCuisines(tags);
  const match = wanted.find((cuisine) => served.includes(cuisine));
  if (!match) return null;
  const distance = distanceKm(origin.lat, origin.lon, at.lat, at.lon);
  if (distance > radiusKm * 1.05) return null;
  const others = served.filter((cuisine) => cuisine !== match).map((cuisine) => LABELS[cuisine].toLowerCase());
  const kind = AMENITY_LABELS[tags.amenity ?? ""];
  return {
    id,
    name,
    cuisine: match,
    cuisineLabel: [LABELS[match], ...others].join(", ") + (kind ? ` · ${kind}` : ""),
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

async function searchOverpass(point: Point, radiusKm: number, cuisines: CuisineId[]) {
  const box = bboxAround(point, radiusKm);
  const { tags, names } = overpassPatterns(cuisines);
  const amenity = `["amenity"~"^(restaurant|fast_food|cafe|food_court|pub|bar|biergarten)$"]`;
  const clauses = [
    `nwr${amenity}["cuisine"~"${tags}",i]`,
    `nwr${amenity}["name"~"${names}",i]`,
    `nwr${amenity}["brand"~"${names}",i]`,
  ];
  if (cuisines.includes("vege")) {
    clauses.push(`nwr${amenity}["diet:vegan"="only"]`, `nwr${amenity}["diet:vegetarian"="only"]`);
  }
  const query = `[out:json][timeout:25][bbox:${box.south},${box.west},${box.north},${box.east}];(${clauses.map((clause) => `${clause};`).join("")});out center tags qt;`;
  const elements = await overpass(query);
  return elements.flatMap((element) => {
    const at = elementPoint(element);
    if (!at) return [];
    const place = toRestaurant(`osm-${element.type ?? "n"}${element.id}`, element.tags ?? {}, at, point, radiusKm, cuisines, "OpenStreetMap");
    return place ? [place] : [];
  });
}

function fromOverture(place: OverturePlace, wanted: CuisineId[]): Restaurant | null {
  const served = CUISINES.filter((cuisine) => place.codes.includes(OVERTURE_CODES[cuisine]));
  const match = wanted.find((cuisine) => served.includes(cuisine));
  if (!match) return null;
  const others = served.filter((cuisine) => cuisine !== match).map((cuisine) => LABELS[cuisine].toLowerCase());
  return {
    id: `ovt-${place.id}`,
    name: place.name,
    cuisine: match,
    cuisineLabel: [LABELS[match], ...others].join(", "),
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

  const key = `restaurants/v5/${[...cuisines].sort().join("+")}/${cacheKeyPoint(point)}/${radiusKm}`;
  try {
    const { value, hit } = await cached(key, CACHE_TTL, async () => {
      const [osm, extra] = await Promise.all([searchOverpass(point, radiusKm, cuisines), overtureFor(point, radiusKm, cuisines)]);
      return mergeOverture(osm, extra, (place) => fromOverture(place, cuisines));
    });
    const results = deduplicate(value);
    const overtureCount = results.filter((place) => place.source === "Overture").length;
    console.info(JSON.stringify({ event: "restaurant-search", cuisines, radiusKm, source: "overpass", cacheHit: hit, overtureCount, resultCount: results.length, ms: Date.now() - started }));
    return NextResponse.json({ results, demoMode: false, sources: overtureCount ? ["OpenStreetMap", "Overture"] : ["OpenStreetMap"] });
  } catch (error) {
    // Overpass is down: fall back to slower, less complete sources.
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
    return NextResponse.json({ results, demoMode: !results.length && fallbacks.every((result) => result.status === "rejected"), sources });
  }
}
