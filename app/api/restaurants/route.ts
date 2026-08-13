import { NextResponse } from "next/server";

type CuisineId = "pizza" | "american" | "italian" | "kebab" | "asian" | "indian" | "georgian" | "polish" | "vege";
type SearchRequest = {
  location?: string;
  coordinates?: { lat: number; lon: number } | null;
  radiusKm?: number;
  cuisines?: CuisineId[];
};
type OverpassElement = {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};
type RestaurantResult = {
  id: string;
  name: string;
  cuisine: CuisineId;
  cuisineLabel: string;
  distanceKm: number;
  address: string;
  score: number;
  latitude: number;
  longitude: number;
  openingHours?: string;
  phone?: string;
  website?: string;
  priceTier: "$" | "$$" | "$$$";
  priceSource: "osm" | "estimate";
  source: "OpenStreetMap" | "Wikidata" | "Nominatim";
};

const CUISINES: CuisineId[] = ["pizza", "american", "italian", "kebab", "asian", "indian", "georgian", "polish", "vege"];
const LABELS: Record<CuisineId, string> = {
  pizza: "Pizza",
  american: "Amerykańska / burgery",
  italian: "Kuchnia włoska",
  kebab: "Kebab",
  asian: "Kuchnia azjatycka",
  indian: "Kuchnia hinduska / indyjska",
  georgian: "Kuchnia gruzińska",
  polish: "Kuchnia polska",
  vege: "Kuchnia roślinna",
};
const OVERPASS_PATTERNS: Record<CuisineId, string> = {
  pizza: "pizza|pizzeria|pizza_hut|domino.?s",
  american: "burger|hamburger|american|steak|barbecue|bbq|wings|fried_chicken|chicken|hot_dog|sandwich|tex.?mex|mcdonald|burger.?king|kfc|popeyes|five.?guys|max.?burgers|bobby.?burger|pasibus|hard.?rock|subway|wingstop|tgi.?friday",
  italian: "italian|pasta|trattoria|osteria|spaghetti|risotto|ristorante",
  kebab: "kebab|turkish|arab|middle_eastern|gyros|shawarma|doner",
  asian: "asian|chinese|japanese|thai|korean|vietnamese|ramen|sushi|indonesian|malaysian|nepalese",
  indian: "indian|india|indyj|hindus|curry|tandoori|biryani|masala|naan",
  georgian: "georgian|georgia|gruziń|gruzin|khinkali|chinkali|khachapuri|chaczapuri|lobio",
  polish: "polish|regional|pierogi|bar mleczny|polska",
  vege: "vegan|vegetarian|plant|vege",
};
const NOMINATIM_TERMS: Record<CuisineId, string[]> = {
  pizza: ["pizza", "pizzeria"],
  american: ["burger", "McDonald's", "Burger King", "KFC", "Popeyes", "steakhouse", "barbecue"],
  italian: ["restauracja włoska", "trattoria", "pasta"],
  kebab: ["kebab", "gyros"],
  asian: ["restauracja azjatycka", "sushi", "ramen"],
  indian: ["restauracja indyjska", "curry", "tandoori", "biryani"],
  georgian: ["restauracja gruzińska", "chinkali", "chaczapuri", "khinkali"],
  polish: ["restauracja polska", "bar mleczny", "pierogi"],
  vege: ["restauracja wegetariańska", "restauracja wegańska"],
};

function isCuisineId(value: unknown): value is CuisineId {
  return typeof value === "string" && CUISINES.includes(value as CuisineId);
}

function detectKnownCuisine(raw: string): CuisineId | null {
  const value = raw.toLowerCase();
  if (/pizza|pizzeria|pizza_hut|pizza hut|domino.?s/.test(value)) return "pizza";
  if (/burger|hamburger|american|steak|barbecue|bbq|wings|fried_chicken|fried chicken|chicken|hot_dog|hot dog|sandwich|tex.?mex|mcdonald|burger.?king|kfc|popeyes|five.?guys|max.?burgers|bobby.?burger|pasibus|hard.?rock|subway|wingstop|tgi.?friday/.test(value)) return "american";
  if (/italian|pasta|trattoria|osteria|spaghetti|risotto|ristorante/.test(value)) return "italian";
  if (/kebab|turkish|arab|middle_eastern|gyros|shawarma|doner/.test(value)) return "kebab";
  if (/georgian|georgia|gruziń|gruzin|khinkali|chinkali|khachapuri|chaczapuri|lobio/.test(value)) return "georgian";
  if (/indian|india|indyj|hindus|curry|tandoori|biryani|masala|naan/.test(value)) return "indian";
  if (/asian|chinese|japanese|thai|korean|vietnamese|ramen|sushi|indonesian|malaysian|nepalese/.test(value)) return "asian";
  if (/vegan|vegetarian|plant|vege/.test(value)) return "vege";
  if (/polish|regional|pierogi|bar mleczny|polska/.test(value)) return "polish";
  return null;
}

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function addressFrom(tags: Record<string, string>) {
  const street = tags["addr:street"];
  const number = tags["addr:housenumber"];
  return street ? [street, number].filter(Boolean).join(" ") : tags["addr:full"] ?? tags["addr:city"] ?? "Adres dostępny w mapach";
}

function priceFrom(tags: Record<string, string>): Pick<RestaurantResult, "priceTier" | "priceSource"> {
  const match = `${tags.price ?? ""} ${tags.charge ?? ""}`.match(/\d+(?:[.,]\d+)?/);
  if (match) {
    const amount = Number(match[0].replace(",", "."));
    return { priceTier: amount <= 35 ? "$" : amount <= 70 ? "$$" : "$$$", priceSource: "osm" };
  }
  const context = `${tags.amenity ?? ""} ${tags.cuisine ?? ""} ${tags.name ?? ""}`.toLowerCase();
  return {
    priceTier: /fast_food|kebab|burger|pizza|food_court/.test(context) ? "$" : /steak|fine_dining|seafood|sushi/.test(context) ? "$$$" : "$$",
    priceSource: "estimate",
  };
}

function phoneFrom(tags: Record<string, string>) {
  return tags.phone ?? tags["contact:phone"] ?? tags.mobile ?? tags["contact:mobile"] ?? undefined;
}

function websiteFrom(tags: Record<string, string>) {
  const raw = tags.website ?? tags["contact:website"] ?? tags.url ?? tags["contact:web"];
  if (!raw) return undefined;
  try {
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    const url = new URL(normalized);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

async function geocode(location: string) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", location);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: { "User-Agent": "co-dzis-jemy/3.0" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("geocoding_failed");
  const data = await response.json() as Array<{ lat: string; lon: string }>;
  if (!data[0]) throw new Error("location_not_found");
  return { lat: Number(data[0].lat), lon: Number(data[0].lon) };
}

async function searchOpenStreetMap(point: { lat: number; lon: number }, radiusKm: number, cuisines: CuisineId[]) {
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos(point.lat * Math.PI / 180));
  const bbox = `${point.lat - latDelta},${point.lon - lonDelta},${point.lat + latDelta},${point.lon + lonDelta}`;
  const pattern = cuisines.map((cuisine) => OVERPASS_PATTERNS[cuisine]).join("|");
  const amenity = "^(restaurant|fast_food|cafe|food_court)$";
  const clauses = [
    `nwr["amenity"~"${amenity}"]["cuisine"~"${pattern}",i]`,
    `nwr["amenity"~"${amenity}"]["name"~"${pattern}",i]`,
    `nwr["amenity"~"${amenity}"]["brand"~"${pattern}",i]`,
    `nwr["amenity"~"${amenity}"]["operator"~"${pattern}",i]`,
  ];
  // Globalny bbox jest szybszy od operatora around, a zapytanie pobiera tylko
  // bieżącą kategorię. Dokładny promień nadal sprawdzamy lokalnie.
  const query = `[out:json][timeout:25][bbox:${bbox}];(${clauses.map((clause) => `${clause};`).join("")});out center tags qt;`;
  let payload: { elements?: OverpassElement[] } | null = null;
  const failures: string[] = [];

  const fetchEndpoint = async (endpoint: string, startDelay: number, signal: AbortSignal) => {
    if (startDelay) await delay(startDelay);
    if (signal.aborted) throw new Error("aborted");
    try {
      const url = new URL(endpoint);
      url.searchParams.set("data", query);
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "co-dzis-jemy/3.1" },
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (response.ok) return await response.json() as { elements?: OverpassElement[] };
      failures.push(`${new URL(endpoint).host}:${response.status}`);
      throw new Error(`http_${response.status}`);
    } catch (error) {
      const reason = error instanceof Error ? error.name : "error";
      if (reason !== "AbortError" || !signal.aborted) failures.push(`${new URL(endpoint).host}:${reason}`);
      throw error;
    }
  };

  const endpoints = [
    ["https://lz4.overpass-api.de/api/interpreter", 0],
    ["https://z.overpass-api.de/api/interpreter", 3500],
    ["https://overpass.openstreetmap.fr/api/interpreter", 7000],
    ["https://overpass.private.coffee/api/interpreter", 10500],
    ["https://overpass.kumi.systems/api/interpreter", 14000],
  ] as const;
  const controllers = endpoints.map(() => new AbortController());
  try {
    payload = await Promise.any(endpoints.map(([endpoint, startDelay], index) => (
      fetchEndpoint(endpoint, startDelay, controllers[index].signal)
    )));
  } catch {
    // Szczegóły wszystkich serwerów trafiają do logu poniżej.
  } finally {
    controllers.forEach((controller) => controller.abort());
  }
  if (!payload) throw new Error(`osm_failed:${failures.join(",")}`);

  return (payload.elements ?? []).map((element): RestaurantResult | null => {
    const tags = element.tags ?? {};
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    const name = tags.name ?? tags.brand ?? tags.operator;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !name) return null;
    const context = `${tags.cuisine ?? ""} ${name} ${tags.brand ?? ""} ${tags.operator ?? ""}`;
    const cuisine = detectKnownCuisine(context);
    if (!cuisine || !cuisines.includes(cuisine)) return null;
    const distance = distanceKm(point.lat, point.lon, latitude as number, longitude as number);
    if (distance > radiusKm * 1.05) return null;
    return {
      id: `osm-${element.id}`,
      name,
      cuisine,
      cuisineLabel: LABELS[cuisine],
      distanceKm: Number(distance.toFixed(1)),
      address: addressFrom(tags),
      score: Math.min(98, Math.round(70 + Math.max(0, 20 - distance * 4) + element.id % 9)),
      latitude: latitude as number,
      longitude: longitude as number,
      openingHours: tags.opening_hours,
      phone: phoneFrom(tags),
      website: websiteFrom(tags),
      ...priceFrom(tags),
      source: "OpenStreetMap",
    };
  }).filter((item): item is RestaurantResult => Boolean(item));
}

async function searchWikidata(point: { lat: number; lon: number }, radiusKm: number, cuisines: CuisineId[]) {
  const sparql = `SELECT DISTINCT ?item ?itemLabel ?location ?cuisineLabel ?website ?phone WHERE { VALUES ?kind { wd:Q11707 wd:Q1311064 wd:Q30022 } ?item wdt:P31/wdt:P279* ?kind; wdt:P625 ?location. OPTIONAL { ?item wdt:P2012 ?cuisine. } OPTIONAL { ?item wdt:P856 ?website. } OPTIONAL { ?item wdt:P1329 ?phone. } SERVICE wikibase:around { ?item wdt:P625 ?location. bd:serviceParam wikibase:center "Point(${point.lon} ${point.lat})"^^geo:wktLiteral; wikibase:radius "${radiusKm}". } SERVICE wikibase:label { bd:serviceParam wikibase:language "pl,en". } } LIMIT 250`;
  const url = new URL("https://query.wikidata.org/sparql");
  url.searchParams.set("query", sparql);
  url.searchParams.set("format", "json");
  const response = await fetch(url, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "co-dzis-jemy/3.0" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("wikidata_failed");
  const payload = await response.json() as { results?: { bindings?: Array<Record<string, { value: string }>> } };
  return (payload.results?.bindings ?? []).map((binding): RestaurantResult | null => {
    const name = binding.itemLabel?.value;
    const match = binding.location?.value?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    if (!name || !match) return null;
    const longitude = Number(match[1]);
    const latitude = Number(match[2]);
    const cuisine = detectKnownCuisine(`${binding.cuisineLabel?.value ?? ""} ${name}`);
    if (!cuisine || !cuisines.includes(cuisine)) return null;
    const distance = distanceKm(point.lat, point.lon, latitude, longitude);
    const qid = binding.item?.value?.split("/").pop() ?? name;
    return {
      id: `wikidata-${qid}`,
      name,
      cuisine,
      cuisineLabel: LABELS[cuisine],
      distanceKm: Number(distance.toFixed(1)),
      address: "Szczegóły dostępne w mapach",
      score: Math.round(68 + Math.max(0, 20 - distance * 4)),
      latitude,
      longitude,
      phone: binding.phone?.value,
      website: websiteFrom({ website: binding.website?.value ?? "" }),
      ...priceFrom({ amenity: "restaurant", cuisine: binding.cuisineLabel?.value ?? "", name }),
      source: "Wikidata",
    };
  }).filter((item): item is RestaurantResult => Boolean(item));
}

async function searchNominatimTerm(point: { lat: number; lon: number }, radiusKm: number, cuisine: CuisineId, term: string) {
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos(point.lat * Math.PI / 180));
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", term);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "50");
  url.searchParams.set("bounded", "1");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("extratags", "1");
  url.searchParams.set("accept-language", "pl");
  url.searchParams.set("viewbox", `${point.lon - lonDelta},${point.lat + latDelta},${point.lon + lonDelta},${point.lat - latDelta}`);
  const response = await fetch(url, {
    headers: { "User-Agent": "co-dzis-jemy/3.0 (POI fallback)" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("nominatim_poi_failed");
  const data = await response.json() as Array<{ place_id: number; display_name: string; name?: string; lat: string; lon: string; type?: string; category?: string; extratags?: Record<string, string> }>;
  return data.map((item): RestaurantResult | null => {
    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    const name = item.name ?? item.display_name.split(",")[0];
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const distance = distanceKm(point.lat, point.lon, latitude, longitude);
    if (distance > radiusKm * 1.15) return null;
    const tags = { ...(item.extratags ?? {}), amenity: item.type ?? item.category ?? "restaurant", cuisine: item.extratags?.cuisine ?? "", name };
    const detectedCuisine = detectKnownCuisine(`${tags.cuisine} ${name} ${tags.brand ?? ""} ${tags.operator ?? ""}`);
    if (detectedCuisine && detectedCuisine !== cuisine) return null;
    return {
      id: `nominatim-${item.place_id}`,
      name,
      cuisine,
      cuisineLabel: LABELS[cuisine],
      distanceKm: Number(distance.toFixed(1)),
      address: item.display_name,
      score: Math.round(70 + Math.max(0, 20 - distance * 4)),
      latitude,
      longitude,
      openingHours: tags.opening_hours,
      phone: phoneFrom(tags),
      website: websiteFrom(tags),
      ...priceFrom(tags),
      source: "Nominatim",
    };
  }).filter((item): item is RestaurantResult => Boolean(item));
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function searchNominatimCategory(point: { lat: number; lon: number }, radiusKm: number, cuisine: CuisineId) {
  const combined: RestaurantResult[] = [];
  let successfulQueries = 0;
  for (const [index, term] of NOMINATIM_TERMS[cuisine].entries()) {
    if (index > 0) await delay(1050);
    try {
      combined.push(...await searchNominatimTerm(point, radiusKm, cuisine, term));
      successfulQueries += 1;
    } catch {
      // Kolejne określenie może nadal zwrócić lokalne punkty POI.
    }
  }
  if (!successfulQueries) throw new Error("nominatim_poi_failed");
  return deduplicate(combined);
}

async function searchNominatim(point: { lat: number; lon: number }, radiusKm: number, cuisines: CuisineId[]) {
  const searches = await Promise.allSettled(cuisines.map((cuisine) => searchNominatimCategory(point, radiusKm, cuisine)));
  if (searches.every((result) => result.status === "rejected")) throw new Error("nominatim_poi_failed");
  return searches.flatMap((result) => result.status === "fulfilled" ? result.value : []);
}

function deduplicate(results: RestaurantResult[]) {
  const seen = new Set<string>();
  return results.filter((item) => {
    const name = item.name.toLowerCase().replace(/[^a-ząćęłńóśźż0-9]/g, "");
    const key = `${name}-${item.latitude.toFixed(3)}-${item.longitude.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.distanceKm - b.distanceKm || b.score - a.score);
}

export async function POST(request: Request) {
  let body: SearchRequest;
  try {
    body = await request.json() as SearchRequest;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane wejściowe" }, { status: 400 });
  }

  const radiusKm = Math.min(10, Math.max(1, Number(body.radiusKm) || 3));
  const cuisines = [...new Set((body.cuisines ?? []).filter(isCuisineId))];
  if (!cuisines.length) cuisines.push("pizza");
  try {
    const point = body.coordinates ?? await geocode(body.location?.trim() || "Warszawa");
    const searches = await Promise.allSettled([
      searchOpenStreetMap(point, radiusKm, cuisines),
      searchNominatim(point, radiusKm, cuisines),
      searchWikidata(point, radiusKm, cuisines),
    ]);
    const sources = searches.flatMap((result, index) => result.status === "fulfilled" ? [["OpenStreetMap", "Nominatim", "Wikidata"][index]] : []);
    const providerCounts = searches.map((result) => result.status === "fulfilled" ? result.value.length : 0);
    const providerErrors = searches.map((result) => result.status === "rejected"
      ? (result.reason instanceof Error ? result.reason.message : String(result.reason))
      : null);
    const results = deduplicate(searches.flatMap((result) => result.status === "fulfilled" ? result.value : []));
    console.info(JSON.stringify({ event: "restaurant-search", cuisines, radiusKm, providerCounts, providerErrors, resultCount: results.length }));
    return NextResponse.json({ results, demoMode: searches.every((result) => result.status === "rejected"), sources });
  } catch {
    return NextResponse.json({ results: [], demoMode: true, sources: [] });
  }
}
