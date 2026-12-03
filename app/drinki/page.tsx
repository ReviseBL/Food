"use client";

import { useState } from "react";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import LocationBar from "../components/LocationBar";
import PlatePicker from "../components/PlatePicker";
import PlateStack from "../components/PlateStack";
import PlaceExplorer from "../components/PlaceExplorer";
import { DEFAULT_LOCATION, DRINK_CATEGORIES, DRINK_LOADING_COPY, findCategory } from "../lib/categories";
import { usePlaceSearch } from "../lib/usePlaceSearch";
import type { Coordinates, DrinkCategoryId, DrinkPlace } from "../lib/types";

export default function DrinksPage() {
  const [location, setLocation] = useState(DEFAULT_LOCATION.label);
  const [coordinates, setCoordinates] = useState<Coordinates | null>(DEFAULT_LOCATION.coordinates);
  const [radius, setRadius] = useState(3);
  const [selected, setSelected] = useState<DrinkCategoryId | null>(null);
  const { results, status, error, setError, search, cancel } = usePlaceSearch<DrinkPlace>("/api/drinks");

  function run(category: DrinkCategoryId | null = selected, radiusKm = radius) {
    if (!category) return setError("Najpierw wybierz rodzaj miejsca poniżej.");
    setSelected(category);
    void search({ location, coordinates, radiusKm, category });
  }

  function changeRadius(value: number) {
    setRadius(value);
    if (selected && status === "done") run(selected, value);
  }

  const current = selected ? findCategory(DRINK_CATEGORIES, selected) : null;

  return (
    <main className="page theme-night" aria-busy={status === "loading"}>
      <SiteHeader active="drinks" />

      <section className="hero hero-split hero-search" aria-labelledby="drinks-title">
        <div className="hero-copy">
        <p className="eyebrow">Tylko 18+ · po pracy</p>
        <h1 id="drinks-title" className="display">na drinka? - <em>nayebka</em></h1>
        <p className="lede">Wybierz klimat wieczoru. Pokażemy bary, puby i sklepy w promieniu.</p>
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
        <PlateStack items={["pubs", "cocktails", "wine"]} />
      </section>

      <section className="menu" aria-labelledby="drink-menu-title">
        <div className="section-head">
          <h2 id="drink-menu-title">Rodzaj miejsca</h2>
          <span>Kliknięcie od razu szuka</span>
        </div>
        <PlatePicker label="Rodzaj miejsca" items={DRINK_CATEGORIES} selected={selected ? [selected] : []} onPick={(id) => run(id)} cookingId={status === "loading" ? selected : null} />
      </section>

      {error && <p className="alert" role="alert">{error}</p>}

      <PlaceExplorer
        results={results}
        status={status}
        heading={current ? current.label : "Wyniki"}
        radius={radius}
        loadingIcon={selected ?? "pubs"}
        loadingCopy={DRINK_LOADING_COPY[selected ?? "pubs"]}
        loadingDetail={current ? `${current.label}, do ${radius} km. Zbieramy pełną listę.` : undefined}
        onCancel={cancel}
        idleTitle="Wybierz klimat"
        idleText="Lista miejsc i mapa pojawią się tutaj."
        emptyText="Zwiększ promień albo wpisz inny adres."
        mapVariant="dark"
      />

      <SiteFooter note="Treści wyłącznie dla osób pełnoletnich." />
    </main>
  );
}
