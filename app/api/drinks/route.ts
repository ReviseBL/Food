import { NextResponse } from "next/server";

type DrinkCategoryId = "pubs" | "cocktails" | "wine" | "alcohol-shops";
type SearchRequest = {
  location?: string;
  coordinates?: { lat: number; lon: number } | null;
  radiusKm?: number;
  category?: DrinkCategoryId;
};
type OverpassElement = {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};
type DrinkPlaceResult = {
  id: string;
  name: string;
  cuisine: DrinkCategoryId;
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
  source: "OpenStreetMap" | "Nominatim";
};

const LABELS: Record<DrinkCategoryId, string> = {
  pubs: "Puby i piwiarnie",
  cocktails: "Bary i koktajle",
  wine: "Wino i wine bary",
  "alcohol-shops": "Sklepy alkoholowe",
};

function isDrinkCategory(value: unknown): value is DrinkCategoryId {
  return value === "pubs" || value === "cocktails" || value === "wine" || value === "alcohol-shops";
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

function priceFrom(tags: Record<string, string>, category: DrinkCategoryId): Pick<DrinkPlaceResult, "priceTier" | "priceSource"> {
  const match = `${tags.price ?? ""} ${tags.charge ?? ""}`.match(/\d+(?:[.,]\d+)?/);
  if (match) {
    const amount = Number(match[0].replace(",", "."));
    return { priceTier: amount <= 25 ? "$" : amount <= 50 ? "$$" : "$$$", priceSource: "osm" };
  }
  return {
    priceTier: category === "cocktails" || category === "wine" ? "$$$" : "$$",
    priceSource: "estimate",
  };
}

async function geocode(location: string) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", location);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: { "User-Agent": "co-dzis-jemy/1.0" },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error("geocoding_failed");
  const data = await response.json() as Array<{ lat: string; lon: string }>;
  if (!data[0]) throw new Error("location_not_found");
  return { lat: Number(data[0].lat), lon: Number(data[0].lon) };
}

function overpassClauses(around: string, category: DrinkCategoryId) {
  switch (category) {
    case "pubs":
      return [
        `nwr(${around})["amenity"="pub"]`,
        `nwr(${around})["amenity"="biergarten"]`,
        `nwr(${around})["microbrewery"="yes"]`,
        `nwr(${around})["craft"="brewery"]`,
        `nwr(${around})["industrial"="brewery"]`,
        `nwr(${around})["amenity"~"^(pub|bar|restaurant|cafe)$"]["brewery"]`,
        `nwr(${around})["amenity"~"^(pub|bar|restaurant|cafe)$"]["name"~"pub|piw|beer|browar|brew|tap|multitap",i]`,
        `nwr(${around})["drink:craft_beer"~"^(yes|served|draught|bottled)$",i]`,
        `nwr(${around})["shop"~"^(alcohol|beverages)$"]["name"~"piw|beer|browar|brew",i]`,
      ];
    case "cocktails":
      return [
        `nwr(${around})["amenity"="bar"]`,
        `nwr(${around})["amenity"~"^(pub|cafe)$"]["drink:cocktail"~"^(yes|served)$",i]`,
      ];
    case "wine":
      return [
        `nwr(${around})["shop"="wine"]`,
        `nwr(${around})["craft"="winery"]`,
        `nwr(${around})["man_made"="winery"]`,
        `nwr(${around})["amenity"~"^(bar|pub|cafe)$"]["drink:wine"~"^(yes|served|retail|bottled)$",i]`,
        `nwr(${around})["amenity"~"^(bar|pub|cafe|restaurant)$"]["name"~"wine|wino|winiarnia|enoteca|vinoteka|vini",i]`,
        `nwr(${around})["shop"~"^(alcohol|beverages)$"]["name"~"wine|wino|winiarnia|enoteca|vinoteka|vini",i]`,
      ];
    case "alcohol-shops":
      return [
        `nwr(${around})["shop"~"^(alcohol|beverages)$"]`,
        `nwr(${around})["shop"="wine"]`,
        `nwr(${around})["shop"~"^(convenience|deli)$"]["alcohol"~"^(yes|only)$",i]`,
        `nwr(${around})["shop"]["name"~"alkohol|alkohole|monopol|liquor|spirits|whisk|wino|wina|wine|piwo|beer",i]`,
        `nwr(${around})["shop"]["name"~"Duży Ben|Duzy Ben|Al\\.?Capone|Świat Alkoholi|Swiat Alkoholi|M&P|Centrum Wina|Fine Wine|Winezja|Kondrat|Alkohole 24",i]`,
        `nwr(${around})["shop"]["brand"~"Duży Ben|Duzy Ben|Al\\.?Capone|Świat Alkoholi|Swiat Alkoholi|M&P|Centrum Wina|Fine Wine|Winezja|Kondrat|Alkohole 24",i]`,
        `nwr(${around})["shop"]["operator"~"Duży Ben|Duzy Ben|Al\\.?Capone|Świat Alkoholi|Swiat Alkoholi|M&P|Centrum Wina|Fine Wine|Winezja|Kondrat|Alkohole 24",i]`,
        `nwr(${around})["shop"="convenience"]["name"~"Żabka|Zabka",i]`,
        `nwr(${around})["shop"="convenience"]["brand"~"Żabka|Zabka",i]`,
        `nwr(${around})["shop"="convenience"]["operator"~"Żabka|Zabka",i]`,
        `nwr(${around})["shop"="supermarket"]["name"~"Żabka|Zabka",i]`,
      ];
  }
}

async function searchOpenStreetMap(point: { lat: number; lon: number }, radiusKm: number, category: DrinkCategoryId) {
  const around = `around:${Math.round(radiusKm * 1000)},${point.lat},${point.lon}`;
  const clauses = overpassClauses(around, category).map((clause) => `${clause};`).join("");
  const query = `[out:json][timeout:22];(${clauses});out center tags;`;
  let payload: { elements?: OverpassElement[] } | null = null;

  for (const endpoint of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "co-dzis-jemy/1.0" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(19000),
      });
      if (response.ok) {
        payload = await response.json() as { elements?: OverpassElement[] };
        break;
      }
    } catch {
      // Drugi serwer Overpass jest zapasowym źródłem danych.
    }
  }
  if (!payload) throw new Error("osm_failed");

  return (payload.elements ?? []).map((element): DrinkPlaceResult | null => {
    const tags = element.tags ?? {};
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    const name = tags.name ?? tags.brand ?? tags.operator;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !name) return null;
    const distance = distanceKm(point.lat, point.lon, latitude as number, longitude as number);
    if (distance > radiusKm * 1.05) return null;
    return {
      id: `osm-${element.id}`,
      name,
      cuisine: category,
      cuisineLabel: LABELS[category],
      distanceKm: Number(distance.toFixed(1)),
      address: addressFrom(tags),
      score: Math.min(98, Math.round(72 + Math.max(0, 18 - distance * 4) + element.id % 7)),
      latitude: latitude as number,
      longitude: longitude as number,
      openingHours: tags.opening_hours,
      phone: phoneFrom(tags),
      website: websiteFrom(tags),
      ...priceFrom(tags, category),
      source: "OpenStreetMap",
    };
  }).filter((item): item is DrinkPlaceResult => Boolean(item));
}

async function searchAlcoholShopsOpenStreetMap(point: { lat: number; lon: number }, radiusKm: number) {
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos(point.lat * Math.PI / 180));
  const bbox = `${point.lat - latDelta},${point.lon - lonDelta},${point.lat + latDelta},${point.lon + lonDelta}`;
  const specialistNames = "alkohol|alkohole|monopol|liquor|spirits|whisk|wino|wina|wine|piwo|beer|Duży Ben|Duzy Ben|Al\\.?Capone|Świat Alkoholi|Swiat Alkoholi|M&P|Centrum Wina|Fine Wine|Winezja|Kondrat|Alkohole 24";
  const query = `[out:json][timeout:25][bbox:${bbox}];(`
    + `nwr["shop"~"^(alcohol|beverages|wine)$"];`
    + `nwr["shop"]["name"~"${specialistNames}",i];`
    + `nwr["shop"]["brand"~"${specialistNames}",i];`
    + `nwr["shop"]["operator"~"${specialistNames}",i];`
    + `nwr["shop"~"^(convenience|supermarket)$"]["name"~"Żabka|Zabka",i];`
    + `nwr["shop"~"^(convenience|supermarket)$"]["brand"~"Żabka|Zabka",i];`
    + `nwr["shop"~"^(convenience|supermarket)$"]["operator"~"Żabka|Zabka",i];`
    + `);out center tags qt;`;
  const failures: string[] = [];
  let payload: { elements?: OverpassElement[] } | null = null;

  for (const endpoint of [
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ]) {
    try {
      const url = new URL(endpoint);
      url.searchParams.set("data", query);
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "co-dzis-jemy/3.1 alcohol-shops" },
        signal: AbortSignal.timeout(20000),
      });
      if (response.ok) {
        payload = await response.json() as { elements?: OverpassElement[] };
        break;
      }
      failures.push(`${url.host}:${response.status}`);
    } catch (error) {
      failures.push(`${new URL(endpoint).host}:${error instanceof Error ? error.name : "error"}`);
    }
  }
  if (!payload) throw new Error(`alcohol_shops_osm_failed:${failures.join(",")}`);

  return (payload.elements ?? []).map((element): DrinkPlaceResult | null => {
    const tags = element.tags ?? {};
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    const name = tags.name ?? tags.brand ?? tags.operator;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !name) return null;
    const distance = distanceKm(point.lat, point.lon, latitude as number, longitude as number);
    if (distance > radiusKm * 1.05) return null;
    return {
      id: `osm-${element.id}`,
      name,
      cuisine: "alcohol-shops",
      cuisineLabel: LABELS["alcohol-shops"],
      distanceKm: Number(distance.toFixed(1)),
      address: addressFrom(tags),
      score: Math.min(98, Math.round(72 + Math.max(0, 18 - distance * 4) + element.id % 7)),
      latitude: latitude as number,
      longitude: longitude as number,
      openingHours: tags.opening_hours,
      phone: phoneFrom(tags),
      website: websiteFrom(tags),
      ...priceFrom(tags, "alcohol-shops"),
      source: "OpenStreetMap",
    };
  }).filter((item): item is DrinkPlaceResult => Boolean(item));
}

async function searchNominatimFallback(point: { lat: number; lon: number }, radiusKm: number, category: DrinkCategoryId) {
  const terms: Record<DrinkCategoryId, string> = {
    pubs: "pub",
    cocktails: "cocktail bar",
    wine: "winiarnia",
    "alcohol-shops": "sklep alkoholowy",
  };
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos(point.lat * Math.PI / 180));
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", terms[category]);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "50");
  url.searchParams.set("bounded", "1");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("extratags", "1");
  url.searchParams.set("accept-language", "pl");
  url.searchParams.set("viewbox", `${point.lon - lonDelta},${point.lat + latDelta},${point.lon + lonDelta},${point.lat - latDelta}`);
  const response = await fetch(url, {
    headers: { "User-Agent": "co-dzis-jemy/1.0 (POI fallback)" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("nominatim_poi_failed");
  const data = await response.json() as Array<{
    place_id: number;
    display_name: string;
    name?: string;
    lat: string;
    lon: string;
    type?: string;
    category?: string;
    extratags?: Record<string, string>;
  }>;

  return data.map((item): DrinkPlaceResult | null => {
    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    const name = item.name ?? item.display_name.split(",")[0];
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const distance = distanceKm(point.lat, point.lon, latitude, longitude);
    if (distance > radiusKm * 1.15) return null;
    const tags = { ...(item.extratags ?? {}), amenity: item.type ?? item.category ?? "bar", name };
    return {
      id: `nominatim-${item.place_id}`,
      name,
      cuisine: category,
      cuisineLabel: LABELS[category],
      distanceKm: Number(distance.toFixed(1)),
      address: item.display_name,
      score: Math.round(70 + Math.max(0, 20 - distance * 4)),
      latitude,
      longitude,
      openingHours: tags.opening_hours,
      phone: phoneFrom(tags),
      website: websiteFrom(tags),
      ...priceFrom(tags, category),
      source: "Nominatim",
    };
  }).filter((item): item is DrinkPlaceResult => Boolean(item));
}

export async function POST(request: Request) {
  let body: SearchRequest;
  try {
    body = await request.json() as SearchRequest;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane wejściowe" }, { status: 400 });
  }

  const radiusKm = Math.min(10, Math.max(1, Number(body.radiusKm) || 3));
  const category = isDrinkCategory(body.category) ? body.category : "pubs";
  try {
    const point = body.coordinates ?? await geocode(body.location?.trim() || "Warszawa");
    let results: DrinkPlaceResult[] = [];
    let osmFailed = false;
    let fallbackFailed = false;
    try {
      results = category === "alcohol-shops"
        ? await searchAlcoholShopsOpenStreetMap(point, radiusKm)
        : await searchOpenStreetMap(point, radiusKm, category);
    } catch (error) {
      osmFailed = true;
      if (category === "alcohol-shops") {
        console.info(JSON.stringify({
          event: "alcohol-shops-search-provider-error",
          provider: "OpenStreetMap",
          message: error instanceof Error ? error.message : String(error),
        }));
      }
    }
    if (results.length < 12 || category === "alcohol-shops") {
      try {
        const supplemental = await searchNominatimFallback(point, radiusKm, category);
        results = [...results, ...supplemental];
      } catch {
        fallbackFailed = true;
      }
    }

    const seen = new Set<string>();
    const deduplicated = results.filter((item) => {
      const normalizedName = item.name.toLowerCase().replace(/[^a-ząćęłńóśźż0-9]/g, "");
      const key = `${normalizedName}-${item.latitude.toFixed(3)}-${item.longitude.toFixed(3)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => {
      if (category === "alcohol-shops") {
        const aConvenience = /żabka|zabka/i.test(a.name) ? 1 : 0;
        const bConvenience = /żabka|zabka/i.test(b.name) ? 1 : 0;
        if (aConvenience !== bConvenience) return aConvenience - bConvenience;
      }
      return a.distanceKm - b.distanceKm || b.score - a.score;
    });

    if (category === "alcohol-shops") {
      console.info(JSON.stringify({
        event: "alcohol-shops-search",
        radiusKm,
        osmFailed,
        fallbackFailed,
        osmCount: results.filter((item) => item.source === "OpenStreetMap").length,
        nominatimCount: results.filter((item) => item.source === "Nominatim").length,
        resultCount: deduplicated.length,
      }));
    }

    return NextResponse.json({ results: deduplicated, demoMode: osmFailed && fallbackFailed });
  } catch {
    return NextResponse.json({ results: [], demoMode: true });
  }
}
