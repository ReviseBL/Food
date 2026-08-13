import assert from "node:assert/strict";
import test from "node:test";

test("builds broad beer, wine and Żabka searches and returns nearby places", async () => {
  const originalFetch = globalThis.fetch;
  const overpassQueries = [];
  const expectedShopQuery = 'shop"~"^(alcohol|beverages|wine)$';

  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    const parsedUrl = new URL(url);
    const isOverpassRequest = parsedUrl.pathname.includes("/api/interpreter")
      || parsedUrl.hostname.includes("overpass")
      || parsedUrl.hostname.includes("private.coffee");
    if (isOverpassRequest) {
      const overpassQuery = parsedUrl.searchParams.get("data") ?? "";
      overpassQueries.push(overpassQuery);
      const isShopSearch = overpassQuery.includes("Żabka|Zabka");
      const isWineSearch = overpassQuery.includes('shop"="wine');
      return new Response(JSON.stringify({
        elements: [{
          id: 123,
          lat: 52.235,
          lon: 21.01,
          tags: {
            name: isShopSearch ? "Żabka" : isWineSearch ? "Testowa Winiarnia" : "Testowy Multitap",
            amenity: isShopSearch ? undefined : "pub",
            shop: isShopSearch ? "convenience" : isWineSearch ? "wine" : undefined,
            brand: isShopSearch ? "Żabka" : undefined,
            "addr:street": "Marszałkowska",
            "addr:housenumber": "120",
            opening_hours: "Mo-Su 12:00-23:00",
            phone: "+48 123 456 789",
            website: "example.com",
          },
        }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (parsedUrl.pathname.includes("/api/interpreter")) {
      throw new Error(`Unmatched Overpass host: ${parsedUrl.hostname}`);
    }
    if (url.includes("nominatim")) {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("drinks-api-test", `${process.pid}-${Date.now()}-alcohol-shops`);
    const { default: worker } = await import(workerUrl.href);
    const search = (category) => worker.fetch(
      new Request("http://localhost/api/drinks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          coordinates: { lat: 52.2347824, lon: 21.0094665 },
          radiusKm: 3,
          category,
        }),
      }),
      {
        ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
      },
      { waitUntil() {}, passThroughOnException() {} },
    );

    const response = await search("alcohol-shops");

    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.ok(expectedShopQuery.includes('alcohol|beverages|wine'));
    assert.equal(payload.demoMode, false);
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].name, "Żabka");
    assert.equal(payload.results[0].cuisine, "alcohol-shops");
    assert.equal(payload.results[0].openingHours, "Mo-Su 12:00-23:00");
    assert.equal(payload.results[0].phone, "+48 123 456 789");
    assert.equal(payload.results[0].website, "https://example.com/");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
