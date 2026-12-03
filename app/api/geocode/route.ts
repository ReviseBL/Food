import { NextResponse } from "next/server";
import { USER_AGENT, cached } from "../../lib/server/osm";

/**
 * Address autocomplete. Uses Photon (built for search-as-you-type on OSM data),
 * because the public Nominatim policy forbids autocomplete.
 */

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    district?: string;
    locality?: string;
    city?: string;
    county?: string;
    countrycode?: string;
  };
};

const POLAND_BBOX = "14.07,49.00,24.15,54.84";

function labelFor(p: NonNullable<PhotonFeature["properties"]>) {
  const streetLine = p.street ? [p.street, p.housenumber].filter(Boolean).join(" ") : undefined;
  const parts = [p.name && p.name !== p.street ? p.name : undefined, streetLine, p.district ?? p.locality, p.city ?? p.county];
  return [...new Set(parts.filter(Boolean))].join(", ");
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim().slice(0, 120) ?? "";
  if (query.length < 3) return NextResponse.json({ suggestions: [] });
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  const bias = Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 ? `${lat.toFixed(2)},${lon.toFixed(2)}` : "52.23,21.01";

  try {
    const { value } = await cached(`photon/v1/${bias}/${encodeURIComponent(query.toLowerCase())}`, 24 * 3600, async () => {
      const url = new URL("https://photon.komoot.io/api/");
      url.searchParams.set("q", query);
      url.searchParams.set("limit", "7");
      url.searchParams.set("bbox", POLAND_BBOX);
      const [biasLat, biasLon] = bias.split(",");
      url.searchParams.set("lat", biasLat);
      url.searchParams.set("lon", biasLon);
      url.searchParams.set("location_bias_scale", "0.4");
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("photon_failed");
      const data = (await response.json()) as { features?: PhotonFeature[] };
      return (data.features ?? []).flatMap((feature, index) => {
        const p = feature.properties ?? {};
        const [lonValue, latValue] = feature.geometry?.coordinates ?? [];
        if (!Number.isFinite(latValue) || !Number.isFinite(lonValue) || (p.countrycode && p.countrycode !== "PL")) return [];
        const label = labelFor(p);
        return [{
          id: `${p.osm_type ?? "x"}${p.osm_id ?? index}`,
          name: p.name ?? (p.street ? [p.street, p.housenumber].filter(Boolean).join(" ") : label.split(",")[0]),
          label,
          kind: p.osm_value ?? p.type ?? "miejsce",
          lat: latValue,
          lon: lonValue,
        }];
      });
    });
    return NextResponse.json({ suggestions: value });
  } catch {
    return NextResponse.json({ suggestions: [] });
  }
}
