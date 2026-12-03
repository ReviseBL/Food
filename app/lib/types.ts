export type CuisineId = "pizza" | "american" | "italian" | "mexican" | "kebab" | "asian" | "japanese" | "vietnamese" | "indian" | "georgian" | "polish" | "vege";
export type DrinkCategoryId = "pubs" | "cocktails" | "clubs" | "wine" | "alcohol-shops";
export type PlaceFeature = "outdoor" | "craft" | "sports";

export type Coordinates = { lat: number; lon: number };

export type LocationSuggestion = { id: string; name: string; label: string; kind: string; lat: number; lon: number };

export type Category<Id extends string = string> = { id: Id; label: string; description: string };

export type Place<Id extends string = string> = {
  id: string;
  name: string;
  cuisine: Id;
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
  source: "OpenStreetMap" | "Wikidata" | "Nominatim" | "Overture";
  features?: PlaceFeature[];
};

export type Restaurant = Place<CuisineId>;
export type NearbyCategoryId = CuisineId | DrinkCategoryId | "other";
/** A place in the "Blisko mnie" view: `cuisine` picks the icon, `categories` drive the filters. */
export type NearbyPlace = Place<NearbyCategoryId> & { categories: NearbyCategoryId[] };
export type DrinkPlace = Place<DrinkCategoryId>;
