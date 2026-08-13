import assert from "node:assert/strict";
import test from "node:test";

test("builds broad beer, wine and Żabka searches and returns nearby places", async () => {
  const originalFetch = globalThis.fetch;
  const overpassQueries = [];

  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("overpass") || url.includes("private.coffee")) {
      const requestUrl = new URL(url);
      const overpassQuery = requestUrl.searchParams.get("data")
        ?? new URLSearchParams(init.body).get("data")
        ?? "";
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
    if (url.includes("nominatim")) {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("drinks-api-test", `${process.pid}-${Date.now()}`);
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

    const response = await search("pubs");

    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.match(overpassQueries[0], /amenity"="pub/);
    assert.match(overpassQueries[0], /craft"="brewery/);
    assert.match(overpassQueries[0], /multitap/);
    assert.equal(payload.demoMode, false);
    assert.equal(payload.results.length, 1);
    assert.equal(payload.results[0].name, "Testowy Multitap");
    assert.equal(payload.results[0].cuisine, "pubs");
    assert.equal(payload.results[0].openingHours, "Mo-Su 12:00-23:00");
    assert.equal(payload.results[0].phone, "+48 123 456 789");
    assert.equal(payload.results[0].website, "https://example.com/");

    const wineResponse = await search("wine");
    const winePayload = await wineResponse.json();
    assert.match(overpassQueries[1], /craft"="winery/);
    assert.match(overpassQueries[1], /winiarnia/);
    assert.equal(winePayload.results[0].name, "Testowa Winiarnia");

    const shopResponse = await search("alcohol-shops");
    const shopPayload = await shopResponse.json();
    assert.match(overpassQueries[2], /Żabka\|Zabka/);
    assert.equal(shopPayload.results[0].name, "Żabka");
    assert.equal(shopPayload.results[0].cuisine, "alcohol-shops");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
