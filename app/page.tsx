"use client";

import { useState } from "react";
import SiteHeader from "./components/SiteHeader";
import SiteFooter from "./components/SiteFooter";
import LocationBar from "./components/LocationBar";
import PlatePicker from "./components/PlatePicker";
import PlateStack from "./components/PlateStack";
import PlaceExplorer from "./components/PlaceExplorer";
import { CUISINES, DEFAULT_LOCATION, FOOD_LOADING_COPY, findCategory } from "./lib/categories";
import { usePlaceSearch } from "./lib/usePlaceSearch";
import type { Coordinates, CuisineId, Restaurant } from "./lib/types";

export default function Home() {
  const [location, setLocation] = useState(DEFAULT_LOCATION.label);
  const [coordinates, setCoordinates] = useState<Coordinates | null>(DEFAULT_LOCATION.coordinates);
  const [radius, setRadius] = useState(3);
  const [selected, setSelected] = useState<CuisineId | null>(null);
  const { results, status, error, setError, search, cancel } = usePlaceSearch<Restaurant>("/api/restaurants");

  function run(cuisine: CuisineId | null = selected, radiusKm = radius) {
    if (!cuisine) return setError("Najpierw wybierz rodzaj kuchni poniżej.");
    setSelected(cuisine);
    void search({ location, coordinates, radiusKm, cuisines: [cuisine] });
  }

  function changeRadius(value: number) {
    setRadius(value);
    if (selected && status === "done") run(selected, value);
  }

  const current = selected ? findCategory(CUISINES, selected) : null;

  return (
    <main className="page" aria-busy={status === "loading"}>
      <SiteHeader active="food" />

      <section className="hero hero-split hero-search" aria-labelledby="main-title">
        <div className="hero-copy">
        <p className="eyebrow">Lunch w okolicy</p>
        <h1 id="main-title" className="display">Na co masz dziś <em>ochotę?</em></h1>
        <p className="lede">Wybierz talerz, a pokażemy wszystkie lokale w promieniu — na liście i na mapie.</p>
        <LocationBar
          label={location}
          coordinates={coordinates}
          onChange={(label, coords) => { setLocation(label); setCoordinates(coords); }}
          radius={radius}
          onRadiusChange={changeRadius}
          onSubmit={() => run()}
          busy={status === "loading"}
          onError={setError}
        />
        </div>
        <PlateStack items={["pizza", "asian", "polish"]} />
      </section>

      <section className="menu" aria-labelledby="menu-title">
        <div className="section-head">
          <h2 id="menu-title">Rodzaj kuchni</h2>
          <span>Kliknięcie od razu szuka</span>
        </div>
        <PlatePicker label="Rodzaj kuchni" items={CUISINES} selected={selected ? [selected] : []} onPick={(id) => run(id)} cookingId={status === "loading" ? selected : null} />
      </section>

      {error && <p className="alert" role="alert">{error}</p>}

      <PlaceExplorer
        results={results}
        status={status}
        heading={current ? current.label : "Wyniki"}
        radius={radius}
        loadingIcon={selected ?? "pizza"}
        loadingCopy={FOOD_LOADING_COPY[selected ?? "pizza"]}
        loadingDetail={current ? `Kuchnia: ${current.label.toLowerCase()}, do ${radius} km. Zbieramy pełną listę.` : undefined}
        onCancel={cancel}
        idleTitle="Wybierz talerz"
        idleText="Lista lokali i mapa pojawią się tutaj."
        emptyText="Zwiększ promień albo wpisz inny adres."
      />

      <SiteFooter />
    </main>
  );
}
