import { NextResponse } from "next/server";
import type { CuisineId, DrinkCategoryId, NearbyCategoryId, NearbyPlace } from "../../lib/types";
import { CUISINE_RULES, detectCuisines } from "../../lib/server/cuisines";
import { drinkCategories, placeFeatures } from "../../lib/server/drinks";
import { osmCandidates, type OsmRow } from "../../lib/server/candidates";
import { OVERTURE_CODES, createMatcher, overturePlaces, type OverturePlace } from "../../lib/server/overture";
import { addressFrom, deduplicate, distanceKm, geocode, isUnavailable, phoneFrom, readPoint, websiteFrom, type Point } from "../../lib/server/osm";

/**
 * "Blisko mnie": every food and drink place within a small radius, each with all of
 * its categories (for filters) and one icon category.
 */

const CUISINES = Object.keys(CUISINE_RULES) as CuisineId[];
const DRINKS: DrinkCategoryId[] = ["pubs", "cocktails", "clubs", "wine", "alcohol-shops"];
// Icon priority: specific Asian kitchens before the umbrella category.
const FOOD_ICON_ORDER: CuisineId[] = ["pizza", "american", "italian", "mexican", "kebab", "japanese", "vietnamese", "asian", "indian", "georgian", "polish", "vege"];
const DRINK_AMENITIES = /^(pub|bar|biergarten|nightclub)$/;
const FOOD_AMENITIES = /^(restaurant|fast_food|cafe|food_court)$/;
const ALL_CODES = [...CUISINES, ...DRINKS].map((id) => OVERTURE_CODES[id]);
const RADII = [0.5, 1, 2];

const LABELS: Record<NearbyCategoryId, string> = {
  pizza: "Pizza", american: "Burgery / amerykańska", italian: "Włoska", mexican: "Meksykańska", kebab: "Kebab",
  asian: "Azjatycka", japanese: "Japońska", vietnamese: "Wietnamska / tajska", indian: "Indyjska", georgian: "Gruzińska",
  polish: "Polska", vege: "Wege", pubs: "Pub", cocktails: "Bar", clubs: "Klub", wine: "Wino", "alcohol-shops": "Sklep alkoholowy",
  other: "Lokal",
};
const AMENITY_LABELS: Record<string, string> = { cafe: "Kawiarnia", fast_food: "Fast food", restaurant: "Restauracja", food_court: "Food court" };

function iconFor(categories: NearbyCategoryId[], amenity: string): NearbyCategoryId {
  const food = FOOD_ICON_ORDER.find((id) => categories.includes(id));
  const drink = DRINKS.find((id) => categories.includes(id));
  if (drink && (DRINK_AMENITIES.test(amenity) || !food)) return drink;
  return food ?? drink ?? "other";
}

function labelFor(categories: NearbyCategoryId[], icon: NearbyCategoryId, amenity: string) {
  const hasSpecificAsian = categories.includes("japanese") || categories.includes("vietnamese");
  const shown = categories.filter((id) => id !== icon && id !== "other" && !(id === "asian" && hasSpecificAsian));
  const lead = icon === "other" ? (AMENITY_LABELS[amenity] ?? LABELS.other) : LABELS[icon];
  return [lead, ...shown.map((id) => LABELS[id].toLowerCase())].join(", ");
}

function priceTier(amenity: string, categories: NearbyCategoryId[]): NearbyPlace["priceTier"] {
  if (amenity === "fast_food" || categories.includes("kebab") || categories.includes("alcohol-shops")) return "$";
  if (categories.includes("cocktails") || categories.includes("clubs") || categories.includes("wine")) return "$$$";
  return "$$";
}

function fromCodes(codes: string) {
  return ([...CUISINES, ...DRINKS] as NearbyCategoryId[]).filter((id) => codes.includes(OVERTURE_CODES[id as CuisineId | DrinkCategoryId]));
}

async function loadRows(point: Point, radiusKm: number) {
  const food = await osmCandidates("food", point, radiusKm);
  if (food.source === "tiles") return { rows: food.rows, source: "tiles" };
  const drinks = await osmCandidates("drinks", point, radiusKm);
  const seen = new Set<string>();
  const rows: OsmRow[] = [];
  for (const row of [...food.rows, ...drinks.rows]) if (!seen.has(row[0])) { seen.add(row[0]); rows.push(row); }
  return { rows, source: "overpass" };
}

export async function POST(request: Request) {
  let body: { coordinates?: unknown; location?: string; radiusKm?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane wejściowe" }, { status: 400 });
  }
  const radiusKm = RADII.includes(Number(body.radiusKm)) ? Number(body.radiusKm) : 0.5;
  const started = Date.now();

  let point: Point;
  try {
    point = readPoint(body.coordinates) ?? (await geocode(body.location?.trim() || "Warszawa"));
  } catch {
    return NextResponse.json({ results: [], demoMode: true });
  }

  try {
    const [{ rows, source }, overture] = await Promise.all([
      loadRows(point, radiusKm),
      overturePlaces(point, radiusKm, ALL_CODES).catch(() => [] as OverturePlace[]),
    ]);
    const findInOverture = createMatcher(overture);
    const results: NearbyPlace[] = [];

    for (const [id, lat, lon, tags] of rows) {
      const name = tags.name ?? tags.brand ?? tags.operator;
      if (!name || isUnavailable(tags)) continue;
      const distance = distanceKm(point.lat, point.lon, lat, lon);
      if (distance > radiusKm * 1.05) continue;
      const amenity = tags.amenity ?? "";
      let categories: NearbyCategoryId[] = [...detectCuisines(tags), ...drinkCategories(tags)];
      const twin = findInOverture(lat, lon, name);
      if (!categories.length && twin) categories = fromCodes(twin.codes);
      if (!categories.length) {
        if (!FOOD_AMENITIES.test(amenity)) continue;
        categories = ["other"];
      }
      const icon = iconFor(categories, amenity);
      results.push({
        id: `osm-${id}`,
        name,
        cuisine: icon,
        categories,
        cuisineLabel: labelFor(categories, icon, amenity),
        distanceKm: Number(distance.toFixed(3)),
        address: addressFrom(tags) || twin?.address || "",
        score: 0,
        latitude: lat,
        longitude: lon,
        openingHours: tags.opening_hours,
        phone: phoneFrom(tags) ?? twin?.phone,
        website: websiteFrom(tags) ?? twin?.website,
        priceTier: priceTier(amenity, categories),
        priceSource: "estimate",
        source: "OpenStreetMap",
        features: placeFeatures(tags),
      });
    }

    // Overture places that OSM does not know at all.
    const findInOsm = createMatcher(rows.map(([, lat, lon, tags]) => ({ lat, lon, name: tags.name ?? tags.brand ?? "" })));
    let overtureCount = 0;
    for (const place of overture) {
      if (findInOsm(place.lat, place.lon, place.name)) continue;
      const categories = fromCodes(place.codes);
      if (!categories.length) continue;
      const icon = iconFor(categories, "");
      overtureCount++;
      results.push({
        id: `ovt-${place.id}`,
        name: place.name,
        cuisine: icon,
        categories,
        cuisineLabel: labelFor(categories, icon, ""),
        distanceKm: Number(place.distanceKm.toFixed(3)),
        address: place.address ?? "",
        score: 0,
        latitude: place.lat,
        longitude: place.lon,
        phone: place.phone,
        website: place.website,
        priceTier: priceTier("", categories),
        priceSource: "estimate",
        source: "Overture",
      });
    }

    const sorted = deduplicate(results);
    console.info(JSON.stringify({ event: "nearby-search", radiusKm, source, overtureCount, resultCount: sorted.length, ms: Date.now() - started }));
    return NextResponse.json({ results: sorted, demoMode: false, center: point });
  } catch (error) {
    console.info(JSON.stringify({ event: "nearby-search", radiusKm, error: error instanceof Error ? error.message : String(error) }));
    return NextResponse.json({ results: [], demoMode: true, center: point });
  }
}
