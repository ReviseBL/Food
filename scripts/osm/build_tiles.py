#!/usr/bin/env python3
"""
Builds static tiles of food & drink places in Poland from an OpenStreetMap extract.

Input: GeoJSON-seq written by `osmium export` (see .github/workflows/osm.yml).
Output: public/osm/v1/t/<lat20>_<lon20>.json (0.05° cells) + meta.json + LICENSE.md
Each tile is a JSON array of rows: [id, lat, lon, tags], where tags keeps only the keys
the app reads (KEEP_TAGS, kept in sync with app/lib/server/candidates.ts).
"""
import argparse
import json
import math
import re
import shutil
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

KEEP_TAGS = [
    "name", "name:en", "brand", "operator", "amenity", "shop", "craft", "cuisine", "opening_hours",
    "phone", "contact:phone", "mobile", "contact:mobile", "website", "contact:website", "url",
    "addr:street", "addr:housenumber", "addr:place", "addr:full", "diet:vegan", "diet:vegetarian", "access",
    "outdoor_seating", "beer_garden", "drink:craft_beer", "drink:cocktail", "drink:wine", "microbrewery", "brewery",
    "sport", "television", "alcohol", "price", "price:level", "charge", "disused:amenity", "was:amenity", "end_date",
]
FOOD_DRINK_AMENITIES = {"restaurant", "fast_food", "cafe", "food_court", "pub", "bar", "biergarten", "nightclub"}
ALCOHOL_SHOPS = {"alcohol", "beverages", "wine"}
CELLS_PER_DEGREE = 20
POLAND = dict(xmin=14.07, xmax=24.15, ymin=49.00, ymax=54.84)
ZABKA = re.compile(r"żabka|zabka", re.I)


def log(*args):
    print(*args, file=sys.stderr, flush=True)


def centroid(geometry):
    kind = geometry.get("type")
    coords = geometry.get("coordinates")
    if kind == "Point":
        return coords[1], coords[0]
    if kind == "LineString":
        ring = coords
    elif kind == "Polygon":
        ring = coords[0]
    elif kind == "MultiPolygon":
        ring = max((polygon[0] for polygon in coords), key=len)
    else:
        return None
    if not ring:
        return None
    points = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
    lon = sum(point[0] for point in points) / len(points)
    lat = sum(point[1] for point in points) / len(points)
    return lat, lon


def wanted(tags):
    if not (tags.get("name") or tags.get("brand")):
        return False
    amenity = tags.get("amenity", "")
    shop = tags.get("shop", "")
    if amenity in FOOD_DRINK_AMENITIES:
        return True
    if shop in ALCOHOL_SHOPS:
        return True
    if shop in {"convenience", "deli", "supermarket"}:
        names = " ".join(filter(None, [tags.get("name"), tags.get("brand"), tags.get("operator")]))
        return tags.get("alcohol") in {"yes", "only"} or bool(ZABKA.search(names))
    return tags.get("craft") in {"brewery", "winery"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", help="GeoJSON-seq from osmium export")
    parser.add_argument("--out", default="public/osm/v1")
    parser.add_argument("--source-date", default=None)
    args = parser.parse_args()

    tiles = defaultdict(list)
    seen = set()
    stats = Counter()
    with open(args.input, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip().lstrip("\x1e")
            if not line:
                continue
            feature = json.loads(line)
            tags = feature.get("properties") or {}
            if not wanted(tags):
                continue
            osm_id = str(feature.get("id") or tags.get("@id") or "")
            if not osm_id or osm_id in seen:
                continue
            point = centroid(feature.get("geometry") or {})
            if not point:
                continue
            lat, lon = point
            if not (POLAND["ymin"] <= lat <= POLAND["ymax"] and POLAND["xmin"] <= lon <= POLAND["xmax"]):
                continue
            seen.add(osm_id)
            slim = {key: str(tags[key]) for key in KEEP_TAGS if tags.get(key) not in (None, "")}
            row = [osm_id, round(lat, 6), round(lon, 6), slim]
            tiles[(math.floor(lat * CELLS_PER_DEGREE), math.floor(lon * CELLS_PER_DEGREE))].append(row)
            stats[slim.get("amenity") or f"shop={slim.get('shop') or slim.get('craft')}"] += 1

    if not seen:
        log("No places found — refusing to replace existing tiles.")
        sys.exit(1)

    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    (out / "t").mkdir(parents=True)
    for (y, x), rows in tiles.items():
        rows.sort(key=lambda row: row[0])
        body = "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows) + "\n]"
        (out / "t" / f"{y}_{x}.json").write_text(body, encoding="utf-8")
    meta = {
        "source": "OpenStreetMap (Geofabrik extract: Poland)",
        "sourceDate": args.source_date,
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "places": len(seen),
        "tiles": len(tiles),
        "byType": dict(stats.most_common()),
    }
    (out / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    (out / "LICENSE.md").write_text(
        "Dane: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright), licencja ODbL 1.0.\n"
        "Wyciąg dla Polski: Geofabrik (https://download.geofabrik.de). Dane przefiltrowane do lokali gastronomicznych,\n"
        "barów i sklepów z alkoholem na potrzeby cojemy.reviselab.pl.\n",
        encoding="utf-8",
    )
    log(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
