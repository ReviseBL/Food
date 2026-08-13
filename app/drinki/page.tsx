"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import InteractiveMap from "../components/InteractiveMap";
import CategoryIcon from "../components/CategoryIcon";

type DrinkCategoryId = "pubs" | "cocktails" | "wine" | "alcohol-shops";
type LocationSuggestion = { id: string; name: string; label: string; kind: string; lat: number; lon: number };

type DrinkPlace = {
  id: string;
  name: string;
  cuisine: DrinkCategoryId;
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
  source: "OpenStreetMap" | "Nominatim";
};

const DEFAULT_LOCATION = "Centrum Marszałkowska, 126/134, Marszałkowska, Centrum, Śródmieście Północne, Śródmieście, Warszawa, województwo mazowieckie, 00-008, Polska";
const CATEGORIES: Array<{ id: DrinkCategoryId; label: string; description: string }> = [
  { id: "pubs", label: "Puby i piwiarnie", description: "Puby, browary, multitapy i ogródki piwne" },
  { id: "cocktails", label: "Bary i koktajle", description: "Cocktail bary i miejsca na wieczór" },
  { id: "wine", label: "Wino", description: "Wine bary, winiarnie i sklepy z winem" },
  { id: "alcohol-shops", label: "Sklepy alkoholowe", description: "Sklepy specjalistyczne i sieć Żabka" },
];

const DRINK_LOADING_COPY: Record<DrinkCategoryId, string[]> = {
  pubs: ["Nalewamy piwo…", "Czekamy, aż opadnie piana…", "Sprawdzamy krany z kraftem…", "Szukamy kufla większego niż poniedziałek…", "Pytamy barmana, co dziś najlepiej leją…", "Liczymy chmiele, zanim się pomylimy…"],
  cocktails: ["Wstrząsamy shakerem…", "Chłodzimy kieliszek…", "Dekorujemy koktajl…", "Szukamy oliwki do martini…", "Ustalamy, czy mieszane, czy wstrząśnięte…", "Sprawdzamy, czy parasolka pasuje do drinka…"],
  wine: ["Otwieramy butelkę wina…", "Dajemy winu odetchnąć…", "Dobieramy odpowiedni kieliszek…", "Wąchamy korek z bardzo poważną miną…", "Szukamy nut porzeczki i dobrych decyzji…", "Sprawdzamy, gdzie sommelier nie ocenia…"],
  "alcohol-shops": ["Przeglądamy półki z trunkami…", "Szukamy sklepów specjalistycznych…", "Sprawdzamy także pobliskie Żabki…", "Porównujemy etykiety jak zawodowi degustatorzy…", "Szukamy półki z czymś ciekawszym niż zwykle…", "Sprawdzamy, gdzie wybór nie kończy się na dwóch butelkach…"],
};

function categoryMeta(id: DrinkCategoryId) {
  return CATEGORIES.find((item) => item.id === id) ?? CATEGORIES[0];
}

export default function DrinksPage() {
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [coordinates, setCoordinates] = useState<{ lat: number; lon: number } | null>({ lat: 52.2347824, lon: 21.0094665 });
  const [radius, setRadius] = useState(3);
  const [selected, setSelected] = useState<DrinkCategoryId>("pubs");
  const [results, setResults] = useState<DrinkPlace[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState(0);
  const skipNextSuggestion = useRef(false);
  const searchController = useRef<AbortController | null>(null);

  const focused = results.find((item) => item.id === focusedId) ?? results[0];
  const selectPlace = useCallback((id: string) => setFocusedId(id), []);
  const cancelSearch = useCallback(() => {
    searchController.current?.abort();
    searchController.current = null;
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setInterval(() => {
      setLoadingMessage((current) => (current + 1) % DRINK_LOADING_COPY[selected].length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [loading, selected]);

  useEffect(() => {
    if (!loading) return;
    const handleEscape = (event: KeyboardEvent) => { if (event.key === "Escape") cancelSearch(); };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [cancelSearch, loading]);

  useEffect(() => {
    if (skipNextSuggestion.current) {
      skipNextSuggestion.current = false;
      return;
    }
    const query = location.trim();
    if (query.length < 3 || coordinates) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggesting(true);
      try {
        const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const payload = await response.json() as { suggestions?: LocationSuggestion[] };
        const nextSuggestions = payload.suggestions ?? [];
        setSuggestions(nextSuggestions);
        setShowSuggestions(true);
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggesting(false);
      }
    }, 450);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [location, coordinates]);

  function chooseSuggestion(item: LocationSuggestion) {
    skipNextSuggestion.current = true;
    setLocation(item.label);
    setCoordinates({ lat: item.lat, lon: item.lon });
    setSuggestions([]);
    setShowSuggestions(false);
    setError("");
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) return setError("Ta przeglądarka nie udostępnia lokalizacji.");
    setError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setCoordinates({ lat: coords.latitude, lon: coords.longitude });
        setLocation("Moja bieżąca lokalizacja");
        setSuggestions([]);
        setShowSuggestions(false);
      },
      () => setError("Nie udało się pobrać lokalizacji. Wpisz adres ręcznie."),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  async function findPlaces(category: DrinkCategoryId = selected) {
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setSelected(category);
    setError("");
    setFocusedId(null);
    setLoadingMessage(0);
    setLoading(true);
    try {
      const response = await fetch("/api/drinks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location, coordinates, radiusKm: radius, category }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("search_failed");
      const payload = await response.json() as { results: DrinkPlace[]; demoMode?: boolean };
      setResults(payload.results);
      setSearched(true);
      if (payload.demoMode) setError("Usługa map chwilowo nie odpowiedziała. Spróbuj ponownie.");
    } catch {
      if (!controller.signal.aborted) {
        setResults([]);
        setSearched(true);
        setError("Nie udało się pobrać lokali. Spróbuj ponownie lub zmień adres.");
      }
    } finally {
      if (searchController.current === controller) {
        searchController.current = null;
        setLoading(false);
      }
    }
  }

  return <main className="app-shell browse-app drinks-app" aria-busy={loading}>
    {loading && <div className="search-loading-overlay cancellable" role="dialog" aria-modal="true" aria-labelledby="drink-search-status" onClick={cancelSearch}>
      <div className="search-loading-card drink-loading-card" onClick={(event) => event.stopPropagation()}>
        <button className="search-loading-close" type="button" onClick={cancelSearch} aria-label="Anuluj wyszukiwanie">×</button>
        <div className="search-loading-visual"><CategoryIcon name={selected} /></div>
        <p className="eyebrow">PRZESZUKUJĘ BAZĘ LOKALI</p>
        <h2 id="drink-search-status" aria-live="polite">{DRINK_LOADING_COPY[selected][loadingMessage]}</h2>
        <p>Sprawdzam kategorię <strong>{categoryMeta(selected).label.toLowerCase()}</strong> w promieniu do <strong>{radius} km</strong>.</p>
        <div className="search-loading-progress" aria-hidden="true"><span /></div>
        <small>To może potrwać chwilę — zbieramy pełną listę.</small>
        <span className="search-cancel-hint">Kliknij poza oknem lub naciśnij Esc, aby anulować.</span>
      </div>
    </div>}

    <header className="topbar">
      <Link className="brand brand-link" href="/"><span className="brand-mark" aria-hidden="true">🍴</span><span>Co dziś jemy?</span></Link>
      <nav className="mode-nav" aria-label="Tryb aplikacji"><Link href="/">Lokale w okolicy</Link><Link href="/glosowanie">Głosowanie grupowe</Link><Link className="active drink-nav-link" href="/drinki">na drinka? - nayebka</Link></nav>
    </header>

    <section className="search-hero drinks-hero" aria-labelledby="drinks-title">
      <div>
        <p className="eyebrow">18+ • LOKALE W TWOJEJ OKOLICY</p>
        <h1 id="drinks-title">na drinka? - nayebka</h1>
        <p>Wybierz klimat, a pokażemy znalezione miejsca i sklepy w wybranym promieniu.</p>
      </div>
      <div className="drink-stickers" aria-hidden="true"><span><CategoryIcon name="pubs" /></span><span><CategoryIcon name="cocktails" /></span><span><CategoryIcon name="wine" /></span></div>
    </section>

    <section className="filters-card" aria-label="Filtry wyszukiwania">
      <div className="location-autocomplete">
        <label className="location-field">
          <span aria-hidden="true">●</span>
          <input
            aria-label="Lokalizacja, ulica, firma lub miejsce"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions && suggestions.length > 0}
            aria-controls="drink-location-suggestions"
            placeholder="Wpisz ulicę, firmę lub nazwę miejsca"
            value={location}
            onFocus={() => suggestions.length && setShowSuggestions(true)}
            onChange={(event) => {
              const value = event.target.value;
              setLocation(value);
              setCoordinates(null);
              setShowSuggestions(true);
              if (value.trim().length < 3) setSuggestions([]);
            }}
          />
          {suggesting && <span className="suggestion-spinner" aria-label="Szukam propozycji">…</span>}
          <button type="button" className="icon-button" onClick={useCurrentLocation} aria-label="Użyj mojej lokalizacji">⌖</button>
        </label>
        {showSuggestions && suggestions.length > 0 && <div id="drink-location-suggestions" className="suggestions-menu" role="listbox" aria-label="Propozycje lokalizacji">
          {suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={item.id} onMouseDown={(event) => { event.preventDefault(); chooseSuggestion(item); }}>
            <span className="suggestion-icon" aria-hidden="true">⌖</span>
            <span><strong>{item.name}</strong><small>{item.label}</small></span>
          </button>)}
        </div>}
      </div>
      <label className="radius-field"><span aria-hidden="true">◎</span><span className="sr-only">Promień wyszukiwania</span>
        <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
          <option value={1}>1 km</option><option value={3}>3 km</option><option value={5}>5 km</option><option value={10}>10 km</option>
        </select>
      </label>
      <button className="search-button" type="button" onClick={() => findPlaces()} disabled={loading}>{loading ? "Szukam…" : "Szukaj"}</button>
    </section>

    <section className="category-section" aria-labelledby="drink-category-title">
      <div className="section-title"><div><p className="eyebrow">WYBIERZ KATEGORIĘ</p><h2 id="drink-category-title">Rodzaj miejsca</h2></div><span>Kliknięcie od razu odświeży wyniki</span></div>
      <div className="category-strip drink-category-strip">
        {CATEGORIES.map((item) => <button type="button" key={item.id} data-category={item.id} className={`category-card ${selected === item.id ? "selected" : ""}`} onClick={() => findPlaces(item.id)} disabled={loading} aria-pressed={selected === item.id}>
          <CategoryIcon name={item.id} /><strong>{item.label}</strong><small>{item.description}</small>
        </button>)}
      </div>
    </section>

    {error && <p className="inline-alert main-alert" role="status">{error}</p>}

    <section className="explorer" aria-live="polite">
      <div className="places-column">
        <div className="places-heading"><div><p className="eyebrow">{categoryMeta(selected).label.toUpperCase()}</p><h2>{searched ? `${results.length} znalezionych lokali` : "Wybierz kategorię"}</h2></div>{searched && <span>do {radius} km</span>}</div>
        {!searched && <div className="empty-state"><span>👆</span><h3>Wybierz rodzaj miejsca</h3><p>Lista lokali i mapa pojawią się tutaj.</p></div>}
        {searched && !loading && results.length === 0 && <div className="empty-state"><span>⌖</span><h3>Brak wyników w tej kategorii</h3><p>Zwiększ promień albo spróbuj innego adresu.</p></div>}
        <div className="long-result-list">
          {results.map((place, index) => {
            const meta = categoryMeta(place.cuisine);
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`;
            return <article className={`place-card ${focused?.id === place.id ? "focused" : ""}`} key={place.id} onClick={() => setFocusedId(place.id)}>
              <button className="place-main" type="button" onClick={() => setFocusedId(place.id)} aria-label={`Pokaż ${place.name} na mapie`}>
                <span className="place-index">{index + 1}</span><CategoryIcon name={meta.id} className="place-icon" />
                <span className="place-copy"><strong>{place.name}</strong><small>{place.cuisineLabel} • {place.address}</small></span>
              </button>
              <div className="place-side">
                <span className="price-tier" title={place.priceSource === "osm" ? "Poziom cen na podstawie danych lokalu w OpenStreetMap" : "Orientacyjny poziom cen oszacowany na podstawie typu lokalu"}>{place.priceTier}<small>{place.priceSource === "estimate" ? " orientacyjnie" : ""}</small></span>
                <strong>{place.distanceKm.toFixed(1).replace(".", ",")} km</strong><a href={mapsUrl} target="_blank" rel="noreferrer">Trasa ↗</a>
              </div>
            </article>;
          })}
        </div>
      </div>

      <aside className="map-column" aria-label="Mapa lokali">
        <div className="map-heading"><div><strong>Interaktywna mapa lokali</strong><span>{results.length ? `${results.length} punktów na mapie` : "Punkty pojawią się po wyszukaniu"}</span></div><span aria-hidden="true">⌖</span></div>
        <div className="map-stage">
          <InteractiveMap results={results} focusedId={focused?.id ?? null} onSelect={selectPlace} />
          {!results.length && <div className="map-placeholder map-overlay"><span>🗺️</span><p>Wybierz kategorię, aby zobaczyć punkty na mapie.</p></div>}
        </div>
        {focused && <div className="map-selection"><CategoryIcon name={focused.cuisine} className="place-icon" /><div className="map-selection-copy"><small>WYBRANY LOKAL</small>{focused.website ? <a className="map-selection-name" href={focused.website} target="_blank" rel="noreferrer">{focused.name} <span aria-hidden="true">↗</span></a> : <strong>{focused.name}</strong>}<span className="map-selection-address">{focused.distanceKm.toFixed(1).replace(".", ",")} km • {focused.address}</span><div className="map-selection-details">{focused.openingHours && <span title="Godziny otwarcia">🕒 {focused.openingHours}</span>}{focused.phone && <a href={`tel:${focused.phone.replace(/[^\d+]/g, "")}`}>☎ {focused.phone}</a>}{focused.website && <a href={focused.website} target="_blank" rel="noreferrer">Strona lokalu ↗</a>}{!focused.openingHours && !focused.phone && !focused.website && <span>Brak dodatkowych danych kontaktowych</span>}</div></div></div>}
      </aside>
    </section>

    <footer className="data-attribution" aria-label="Źródła mapy i danych">
      <p>Mapa: <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> i <a href="https://maplibre.org/" target="_blank" rel="noreferrer">MapLibre</a> • kafelki <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> • dane mapowe © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
      <p>Informacje o lokalach: OpenStreetMap i Nominatim. Strony, telefony i godziny są pokazywane tylko wtedy, gdy udostępniono je w źródle. Oferta wyłącznie dla osób pełnoletnich.</p>
    </footer>
  </main>;
}
