#!/usr/bin/env python3
"""
Builds static tiles of food & drink places in Poland from the latest Overture Maps release.

Output: public/overture/v1/t/<lat10>_<lon10>.json (0.1° cells) + meta.json + LICENSE.md
Each tile is a JSON array of rows:
  [id, name, lat, lon, codes, website, phone, address, confidence]
codes: one letter per category — P pizza, A american, I italian, K kebab, S asian,
N indian, G georgian, L polish, V vege, M mexican, J japanese, T vietnamese/thai, B pubs, C bars/cocktails, D clubs, W wine, X alcohol shops.

Run monthly by .github/workflows/overture.yml. Needs only `pip install duckdb`.
"""
import argparse
import json
import math
import re
import shutil
import sys
import unicodedata
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import duckdb

STAC = "https://stac.overturemaps.org/catalog.json"
POLAND = dict(xmin=14.07, xmax=24.15, ymin=49.00, ymax=54.84)
MIN_CONFIDENCE = 0.7

# Keywords are matched as whole words inside taxonomy values ("pizza" matches
# "pizza_restaurant", "american" does NOT match "latin_american_restaurant" thanks to
# EXCLUDED_BEFORE). Only the place's own primary category and its ancestors are used:
# Overture's "alternates" are too loose (pierogi places tagged dumpling, milk bars diner).
FOOD_KEYWORDS = {
    "P": ["pizza"],
    "A": ["burger", "american", "steakhouse", "steak house", "steak", "barbecue", "bbq", "hot dog", "chicken wings", "fried chicken", "smokehouse"],
    "I": ["italian", "trattoria"],
    "M": ["mexican", "tex mex", "latin american", "tacos", "taco", "burrito", "peruvian", "brazilian", "colombian", "venezuelan", "cuban", "argentinian"],
    "K": ["kebab", "doner", "turkish", "middle eastern", "lebanese", "falafel", "shawarma", "syrian", "persian", "arab", "levantine"],
    "S": ["asian", "chinese", "japanese", "sushi", "thai", "korean", "vietnamese", "ramen", "noodle", "noodles", "dim sum", "indonesian", "malaysian", "taiwanese", "poke", "cantonese", "szechuan", "pho", "filipino"],
    "J": ["japanese", "sushi", "ramen", "izakaya", "udon", "yakitori"],
    "T": ["vietnamese", "thai", "pho", "laotian", "cambodian"],
    "N": ["indian", "pakistani", "nepalese", "bangladeshi", "sri lankan", "curry", "himalayan"],
    "G": ["georgian"],
    "L": ["polish"],
    "V": ["vegan", "vegetarian"],
}
DRINK_KEYWORDS = {
    "B": ["pub", "beer bar", "beer garden", "brewery", "brewpub", "gastropub", "beer hall"],
    "W": ["wine bar", "winery", "wine store", "wine shop"],
    "X": ["liquor store", "beer wine and spirits", "wine store", "beer store", "off license", "liquor"],
}
EXCLUDED_BEFORE = {"american": {"latin", "south", "central", "native"}}
# Exact primary values that make a place a "bar" (generic `bar` is also an ancestor of
# wine and beer bars, so only the place's own primary value counts here).
BAR_VALUES = {"bar", "cocktail_bar", "lounge", "speakeasy", "sports_bar", "dive_bar", "hotel_bar", "karaoke_bar", "piano_bar", "whiskey_bar", "tiki_bar", "rooftop_bar"}
CLUB_VALUES = {"night_club", "nightclub", "dance_club", "disco", "dance_hall"}
MILK_BAR = re.compile(r"bar mleczny|mleczarnia|milk bar", re.I)

NAME_RULES = [
    ("P", r"pizz"),
    ("A", r"burger|steak|bbq|smokehouse"),
    ("I", r"trattoria|osteria|ristorante|włosk"),
    ("K", r"kebab|kebap|döner|doner|gyros|falafel|szawarma|shawarma"),
    ("S", r"sushi|ramen|(^|\s)wok(\s|$)|thai|tajsk|azjat|chińsk|wietnam|japońsk|korea"),
    ("J", r"sushi|ramen|izakaya|japońsk"),
    ("T", r"(^|\s)pho(\s|$)|thai|tajsk|wietnam|vietnam"),
    ("M", r"taco|taqueria|burrito|mexican|meksyk"),
    ("N", r"indyj|hindus|curry|tandoor|nepal|masala"),
    ("G", r"gruzi|chinkal|chaczapur|khinkal|khachapur"),
    ("L", r"pierog|bar mleczny|karczma|gospoda"),
    ("V", r"vegan|wegań|wege|vege"),
]


def log(*args):
    print(*args, file=sys.stderr, flush=True)


def latest_release():
    with urllib.request.urlopen(STAC, timeout=30) as response:
        catalog = json.load(response)
    release = catalog.get("latest")
    if not release:
        children = [link.get("href", "") for link in catalog.get("links", []) if link.get("rel") == "child"]
        release = sorted(re.findall(r"\d{4}-\d{2}-\d{2}\.\d+", " ".join(children)))[-1]
    return release


def column_names(con, source):
    return {row[0] for row in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{source}', hive_partitioning=1) LIMIT 0").fetchall()}


def query(con, source, columns):
    if "taxonomy" in columns:
        tax = "taxonomy.primary AS primary_cat, taxonomy.alternates AS alternates, taxonomy.hierarchy AS hierarchy"
        is_food = "(list_contains(taxonomy.hierarchy, 'food_and_drink') OR regexp_matches(coalesce(taxonomy.primary, ''), 'liquor|wine|beer|spirits'))"
    else:
        tax = "categories.primary AS primary_cat, categories.alternate AS alternates, []::VARCHAR[] AS hierarchy"
        is_food = "regexp_matches(coalesce(categories.primary, ''), 'restaurant|food|pizza|burger|kebab|sushi|bar|pub|cafe|bistro|eatery|liquor|wine|beer|brewery|diner|grill')"
    status = "AND (operating_status IS NULL OR operating_status = 'open')" if "operating_status" in columns else ""
    sql = f"""
        SELECT id, names.primary AS name,
               (bbox.ymin + bbox.ymax) / 2 AS lat, (bbox.xmin + bbox.xmax) / 2 AS lon,
               {tax}, confidence,
               websites[1] AS website, phones[1] AS phone,
               addresses[1].freeform AS address, addresses[1].locality AS locality, addresses[1].country AS country
        FROM read_parquet('{source}', hive_partitioning=1)
        WHERE bbox.xmin BETWEEN {POLAND['xmin']} AND {POLAND['xmax']}
          AND bbox.ymin BETWEEN {POLAND['ymin']} AND {POLAND['ymax']}
          AND confidence >= {MIN_CONFIDENCE}
          AND names.primary IS NOT NULL
          AND {is_food}
          {status}
    """
    return con.execute(sql).fetchall()


def has_phrase(words, phrase):
    target = phrase.split()
    for start in range(len(words) - len(target) + 1):
        if words[start:start + len(target)] == target:
            before = words[start - 1] if start > 0 else None
            if before not in EXCLUDED_BEFORE.get(phrase, set()):
                return True
    return False


def codes_for(name, primary, alternates, hierarchy):
    """alternates is accepted for compatibility but deliberately ignored (too noisy)."""
    values = [value.lower() for value in [primary, *(hierarchy or [])] if value]
    word_lists = [value.split("_") for value in values]
    codes = []
    for code, phrases in {**FOOD_KEYWORDS, **DRINK_KEYWORDS}.items():
        if any(has_phrase(words, phrase) for words in word_lists for phrase in phrases):
            codes.append(code)
    own = (primary or "").lower()
    if own in BAR_VALUES:
        codes.append("C")
    if own in CLUB_VALUES:
        codes.append("D")
    lowered = (name or "").lower()
    if MILK_BAR.search(lowered):
        codes = [code for code in codes if code not in "ACS"] + ["L"]
    joined = "|".join(values)
    is_food_place = "restaurant" in joined or "eatery" in joined or "food" in joined
    if is_food_place and not any(code in FOOD_KEYWORDS for code in codes):
        codes.extend(code for code, pattern in NAME_RULES if re.search(pattern, lowered))
    order = "PAIMKSJTNGLVBCDWX"
    return "".join(sorted(set(codes), key=order.index))


def clean_url(url):
    if not url:
        return None
    url = url.strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    return url if len(url) < 200 else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="public/overture/v1")
    parser.add_argument("--release", default=None)
    parser.add_argument("--source", default=None, help="local parquet glob, for testing")
    args = parser.parse_args()

    release = args.release or latest_release()
    source = args.source or f"s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*"
    log(f"Overture release {release}")

    con = duckdb.connect()
    if source.startswith("s3://"):
        con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    con.execute("SET enable_progress_bar=false;")
    columns = column_names(con, source)
    log("columns:", ", ".join(sorted(columns)))
    rows = query(con, source, columns)
    log(f"{len(rows)} candidate places")

    tiles = defaultdict(list)
    counts = defaultdict(int)
    kept = 0
    for (gers_id, name, lat, lon, primary, alternates, hierarchy, confidence, website, phone, address, locality, country) in rows:
        if country and country.upper() != "PL":
            continue
        codes = codes_for(name, primary, alternates, hierarchy)
        if not codes:
            continue
        street = address.strip() if address else None
        if street and locality and locality.lower() not in street.lower():
            street = f"{street}, {locality}"
        row = [gers_id[-12:], unicodedata.normalize("NFC", name.strip()), round(lat, 5), round(lon, 5), codes,
               clean_url(website), phone.strip() if phone else None, street, round(float(confidence or 0), 2)]
        tiles[(math.floor(lat * 10), math.floor(lon * 10))].append(row)
        kept += 1
        for code in codes:
            counts[code] += 1

    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    (out / "t").mkdir(parents=True)
    for (lat10, lon10), items in tiles.items():
        items.sort(key=lambda item: item[0])
        (out / "t" / f"{lat10}_{lon10}.json").write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    meta = {"release": release, "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "places": kept, "tiles": len(tiles), "byCode": dict(sorted(counts.items()))}
    (out / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (out / "LICENSE.md").write_text(
        "Dane miejsc: Overture Maps Foundation (https://overturemaps.org), wydanie " + release + ".\n"
        "Licencje: CDLA Permissive 2.0 (https://cdla.dev/permissive-2-0/) oraz Apache 2.0 dla danych pochodzących z Foursquare OS Places.\n"
        "Dane przetworzone (filtrowanie i uproszczenie) na potrzeby cojemy.reviselab.pl.\n",
        encoding="utf-8",
    )
    log(json.dumps(meta))


if __name__ == "__main__":
    main()
