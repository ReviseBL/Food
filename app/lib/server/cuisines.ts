import type { CuisineId } from "../types";

/**
 * Cuisine rules. `tags` are exact values of the OSM `cuisine` tag (split on ";"),
 * `names` are word starts matched in name/brand/operator. A trailing "|" in a name
 * keyword means "whole word only" (so "wok" does not match "Wokół").
 */
export const CUISINE_RULES: Record<CuisineId, { tags: string[]; names: string[] }> = {
  pizza: {
    tags: ["pizza", "pizzeria", "italian_pizza", "neapolitan_pizza"],
    names: ["pizz", "domino's", "dominos"],
  },
  american: {
    tags: ["burger", "american", "steak_house", "steak", "barbecue", "bbq", "wings", "chicken", "fried_chicken", "hot_dog", "diner", "smokehouse"],
    names: ["burger", "steak", "bbq", "barbecue", "smokehouse", "wings|", "kfc|", "mcdonald", "popeyes", "five guys", "max premium", "bobby burger", "pasibus", "hard rock cafe", "wingstop", "tgi friday", "hot dog"],
  },
  italian: {
    tags: ["italian", "pasta", "italian_pizza", "neapolitan_pizza"],
    names: ["trattoria", "osteria", "ristorante", "pasta", "spaghett", "risott", "italian", "włosk"],
  },
  mexican: {
    tags: ["mexican", "tex-mex", "tex_mex", "latin_american", "tacos", "taco", "burrito", "peruvian", "brazilian", "colombian", "venezuelan", "cuban", "argentinian"],
    names: ["taco", "taqueria", "burrito", "quesadill", "nachos", "mexican", "meksyk", "tex-mex", "tex mex"],
  },
  kebab: {
    tags: ["kebab", "doner", "döner", "turkish", "arab", "lebanese", "middle_eastern", "shawarma", "gyros", "falafel", "syrian", "persian", "iranian", "levantine", "israeli"],
    names: ["kebab", "kebap", "doner", "döner", "gyros", "shawarma", "szawarma", "falafel", "lebanese", "libańsk", "turkish", "turecki", "turecka"],
  },
  asian: {
    tags: ["asian", "chinese", "japanese", "thai", "korean", "vietnamese", "ramen", "sushi", "indonesian", "malaysian", "nepalese", "tibetan", "noodle", "noodles", "dumpling", "dumplings", "dim_sum", "filipino", "mongolian", "taiwanese", "pho", "poke", "izakaya", "udon", "onigiri", "yakitori", "laotian", "cambodian"],
    names: ["sushi", "ramen", "wok|", "pho|", "bao|", "udon", "izakaya", "dim sum", "thai", "tajsk", "chińsk", "chinese", "japońsk", "japanese", "korea", "koreań", "wietnam", "vietnam", "azjat", "asia", "noodle"],
  },
  japanese: {
    tags: ["japanese", "sushi", "ramen", "izakaya", "udon", "onigiri", "yakitori"],
    names: ["sushi", "ramen", "izakaya", "udon", "japońsk", "japanese", "omakase", "yakitori"],
  },
  vietnamese: {
    tags: ["vietnamese", "thai", "pho", "laotian", "cambodian"],
    names: ["pho|", "thai", "tajsk", "wietnam", "vietnam", "banh mi", "pad thai"],
  },
  indian: {
    tags: ["indian", "pakistani", "nepalese", "bangladeshi", "sri_lankan", "curry", "tandoori", "biryani"],
    names: ["indian", "indyjsk", "hindusk", "curry", "tandoor", "biryani", "masala", "nepal", "maharaj", "bombay", "delhi", "taj mahal"],
  },
  georgian: {
    tags: ["georgian", "khinkali", "khachapuri"],
    names: ["gruzi", "georgian", "chinkal", "khinkal", "chaczapur", "khachapur", "tbilis", "batumi", "kartuli", "suliko"],
  },
  polish: {
    tags: ["polish", "regional", "pierogi", "silesian", "kashubian"],
    names: ["pierog", "bar mleczny", "karczma", "gospoda", "polsk", "u babci", "kuchnia domowa", "swojsk"],
  },
  vege: {
    tags: ["vegan", "vegetarian", "plant_based", "plant-based"],
    names: ["vegan", "wegań", "wege", "vege", "roślin", "plant based"],
  },
};

const CUISINE_IDS = Object.keys(CUISINE_RULES) as CuisineId[];

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()[\]\\]/g, "\\$&");
}

const NAME_MATCHERS: Record<CuisineId, RegExp> = Object.fromEntries(CUISINE_IDS.map((id) => {
  const alternatives = CUISINE_RULES[id].names.map((keyword) => keyword.endsWith("|")
    ? `${escapeRegex(keyword.slice(0, -1))}(?![\\p{L}\\d])`
    : escapeRegex(keyword));
  return [id, new RegExp(`(?<![\\p{L}\\d])(?:${alternatives.join("|")})`, "iu")];
})) as Record<CuisineId, RegExp>;

/** Overpass (POSIX ERE) alternations used to fetch candidates; JS does the exact filtering. */
export function overpassPatterns(cuisines: CuisineId[]) {
  const tags = new Set<string>();
  const names = new Set<string>();
  for (const id of cuisines) {
    CUISINE_RULES[id].tags.forEach((tag) => tags.add(tag));
    CUISINE_RULES[id].names.forEach((name) => names.add(name.replace(/\|$/, "")));
  }
  const clean = (value: string) => value.replace(/[.*+?^${}()[\]\\"]/g, ".");
  return { tags: [...tags].map(clean).join("|"), names: [...names].map(clean).join("|") };
}

function tagTokens(value: string | undefined) {
  return (value ?? "").toLowerCase().split(/[;,]/).map((token) => token.trim().replace(/\s+/g, "_")).filter(Boolean);
}

/**
 * Every cuisine a place serves. The cuisine tag wins when present (it is curated);
 * names are only used for places without one, so "Pizzeria Polska" stays a pizzeria.
 */
export function detectCuisines(tags: Record<string, string>): CuisineId[] {
  const found = new Set<CuisineId>();
  let tokens = tagTokens(tags.cuisine);
  // "dumpling" is used both for Asian dumplings and for Polish pierogi.
  if (/pierog|uszka/i.test(tags.name ?? "")) tokens = tokens.map((token) => (/^dumplings?$/.test(token) ? "pierogi" : token));
  for (const id of CUISINE_IDS) {
    if (tokens.some((token) => CUISINE_RULES[id].tags.includes(token))) found.add(id);
  }
  if (!found.size) {
    const text = [tags.name, tags.brand, tags.operator, tags["name:en"]].filter(Boolean).join(" · ");
    for (const id of CUISINE_IDS) if (NAME_MATCHERS[id].test(text)) found.add(id);
  }
  if (/^only$/i.test(tags["diet:vegan"] ?? "") || /^only$/i.test(tags["diet:vegetarian"] ?? "")) found.add("vege");
  return CUISINE_IDS.filter((id) => found.has(id));
}
