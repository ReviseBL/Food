import { NextResponse } from "next/server";

type NominatimResult = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  category?: string;
  namedetails?: Record<string, string>;
};

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 3) return NextResponse.json({ suggestions: [] });

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "7");
    url.searchParams.set("countrycodes", "pl");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("namedetails", "1");
    url.searchParams.set("extratags", "1");
    url.searchParams.set("accept-language", "pl");
    const response = await fetch(url, {
      headers: { "User-Agent": "co-dzis-jemy/1.0 (address autocomplete)" },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error("suggestions_failed");
    const data = await response.json() as NominatimResult[];
    return NextResponse.json({
      suggestions: data.map((item) => ({
        id: String(item.place_id),
        name: item.namedetails?.name ?? item.display_name.split(",")[0],
        label: item.display_name,
        kind: item.type ?? item.category ?? "miejsce",
        lat: Number(item.lat),
        lon: Number(item.lon),
      })),
    });
  } catch {
    return NextResponse.json({ suggestions: [] });
  }
}
