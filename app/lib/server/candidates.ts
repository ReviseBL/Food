/**
 * Raw OSM places around a point. Primary source: our own weekly copy of OSM for Poland
 * (public/osm/v1, built by scripts/osm/build_tiles.py). Live Overpass is used only when
 * that copy is missing, so a busy Overpass server can no longer drop places from results.
 */
import { bboxAround, cacheKeyPoint, cached, elementPoint, overpass, type Point } from "./osm";
import { loadTiles } from "./tiles";

export type OsmRow = [id: string, lat: number, lon: number, tags: Record<string, string>];
export type CandidateKind = "food" | "drinks";

/** Tags the app reads; everything else is dropped to keep caches and tiles small. */
export const KEEP_TAGS = [
  "name", "name:en", "brand", "operator", "amenity", "shop", "craft", "cuisine", "opening_hours",
  "phone", "contact:phone", "mobile", "contact:mobile", "website", "contact:website", "url",
  "addr:street", "addr:housenumber", "addr:place", "addr:full", "diet:vegan", "diet:vegetarian", "access",
  "outdoor_seating", "beer_garden", "drink:craft_beer", "drink:cocktail", "drink:wine", "microbrewery", "brewery",
  "sport", "television", "alcohol", "price", "price:level", "charge", "disused:amenity", "was:amenity", "end_date",
];

export const OSM_TILE_DATASET = "osm/v1";
export const OSM_CELLS_PER_DEGREE = 20; // 0.05° tiles, ~5.5 × 3.4 km in Poland

function slimTags(tags: Record<string, string> = {}) {
  const slim: Record<string, string> = {};
  for (const key of KEEP_TAGS) if (tags[key] !== undefined) slim[key] = tags[key];
  return slim;
}

function liveQuery(kind: CandidateKind, point: Point, radiusKm: number) {
  const box = bboxAround(point, radiusKm);
  const head = `[out:json][timeout:25][bbox:${box.south},${box.west},${box.north},${box.east}];`;
  const clauses = kind === "food"
    ? [`nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|pub|bar|biergarten)$"]`]
    : [
      `nwr["amenity"~"^(pub|bar|biergarten|nightclub)$"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["brewery"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["microbrewery"="yes"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["drink:craft_beer"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["drink:cocktail"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["drink:wine"]`,
      `nwr["amenity"~"^(restaurant|cafe)$"]["name"~"(^|[^a-zA-Z])(pub|piw|beer|browar|brew|multitap|craft|cocktail|koktajl|wine|wino|winiarni|enotec|vino)",i]`,
      `nwr["shop"~"^(alcohol|beverages|wine)$"]`,
      `nwr["shop"~"^(convenience|deli)$"]["alcohol"~"^(yes|only)$"]`,
      `nwr["shop"]["name"~"(^|[^a-zA-Z])(alkohol|monopol|liquor|spirits|whisk)|Duży Ben|Duzy Ben|Al.?Capone|Świat Alkoholi|M&P|Centrum Wina|Winezja|Kondrat",i]`,
      `nwr["shop"~"^(convenience|supermarket)$"]["brand"~"Żabka|Zabka",i]`,
      `nwr["shop"~"^(convenience|supermarket)$"]["name"~"Żabka|Zabka",i]`,
      `nwr["craft"~"^(brewery|winery)$"]`,
    ];
  return `${head}(${clauses.map((clause) => `${clause};`).join("")});out center tags qt;`;
}

export async function osmCandidates(kind: CandidateKind, point: Point, radiusKm: number): Promise<{ rows: OsmRow[]; source: "tiles" | "overpass"; cacheHit: boolean }> {
  const tiles = await loadTiles<OsmRow>(OSM_TILE_DATASET, point, radiusKm, OSM_CELLS_PER_DEGREE);
  if (tiles) return { rows: tiles, source: "tiles", cacheHit: false };
  const { value, hit } = await cached(`osm-live/v1/${kind}/${cacheKeyPoint(point)}/${radiusKm}`, 12 * 3600, async () => {
    const elements = await overpass(liveQuery(kind, point, radiusKm));
    return elements.flatMap((element): OsmRow[] => {
      const at = elementPoint(element);
      return at ? [[`${(element.type ?? "node")[0]}${element.id}`, at.lat, at.lon, slimTags(element.tags)]] : [];
    });
  });
  return { rows: value, source: "overpass", cacheHit: hit };
}
