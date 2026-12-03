import type { DrinkCategoryId, PlaceFeature } from "../types";

const SPECIALISTS = /duży ben|duzy ben|al\.?\s?capone|świat alkoholi|swiat alkoholi|m&p|centrum wina|fine wine|winezja|kondrat|alkohole 24/i;
const word = (alternatives: string) => new RegExp(`(?<![\\p{L}])(?:${alternatives})`, "iu");
const PUB_NAME = word("pub|piw|beer|browar|brew|multitap|craft");
const BAR_NAME = word("cocktail|koktajl|speakeasy");
const WINE_NAME = word("wine|wino|wina|winiarni|enotec|vinote|vino|vini");
const SHOP_NAME = word("alkohol|monopol|liquor|spirits|whisk");
const YES_SERVED = /^(yes|served|draught|bottled|retail)$/i;

/** Every drinks category a place belongs to, from its OSM tags. */
export function drinkCategories(tags: Record<string, string>): DrinkCategoryId[] {
  const amenity = tags.amenity ?? "";
  const shop = tags.shop ?? "";
  const name = [tags.name, tags.brand, tags.operator].filter(Boolean).join(" · ");
  const found = new Set<DrinkCategoryId>();
  const servesDrinks = /^(bar|restaurant|cafe|pub|biergarten)$/.test(amenity);

  if (amenity === "pub" || amenity === "biergarten") found.add("pubs");
  if (servesDrinks && (tags.brewery || tags.microbrewery === "yes" || YES_SERVED.test(tags["drink:craft_beer"] ?? "") || PUB_NAME.test(name))) found.add("pubs");
  if (tags.craft === "brewery" && amenity) found.add("pubs");

  if (amenity === "bar") found.add("cocktails");
  if (servesDrinks && (YES_SERVED.test(tags["drink:cocktail"] ?? "") || BAR_NAME.test(name))) found.add("cocktails");

  if (amenity === "nightclub") found.add("clubs");

  if (shop === "wine" || tags.craft === "winery") found.add("wine");
  if (servesDrinks && (/^(yes|served)$/i.test(tags["drink:wine"] ?? "") || WINE_NAME.test(name))) found.add("wine");
  if (/^(alcohol|beverages)$/.test(shop) && WINE_NAME.test(name)) found.add("wine");

  if (/^(alcohol|beverages|wine)$/.test(shop)) found.add("alcohol-shops");
  if (/^(convenience|deli)$/.test(shop) && /^(yes|only)$/i.test(tags.alcohol ?? "")) found.add("alcohol-shops");
  if (shop && (SHOP_NAME.test(name) || SPECIALISTS.test(name))) found.add("alcohol-shops");
  if (/^(convenience|supermarket)$/.test(shop) && /żabka|zabka/i.test(name)) found.add("alcohol-shops");

  return [...found];
}

/** Extra facts used by the result filters (beer garden, craft beer, sports on TV). */
export function placeFeatures(tags: Record<string, string>): PlaceFeature[] {
  const features: PlaceFeature[] = [];
  const outdoor = (tags.outdoor_seating ?? "").toLowerCase();
  if ((outdoor && outdoor !== "no") || tags.beer_garden === "yes" || tags.amenity === "biergarten") features.push("outdoor");
  const name = tags.name ?? "";
  if (YES_SERVED.test(tags["drink:craft_beer"] ?? "") || tags.microbrewery === "yes" || tags.craft === "brewery" || /various|multitap/i.test(tags.brewery ?? "") || /multitap|craft|kraft/i.test(name)) features.push("craft");
  const isDrinkPlace = /^(pub|bar|biergarten|restaurant|nightclub)$/.test(tags.amenity ?? "");
  if (isDrinkPlace && ((tags.sport && tags.sport !== "no") || /^(yes|sport)$/i.test(tags.television ?? "") || /sports?\s?bar|sport pub/i.test(name))) features.push("sports");
  return features;
}
