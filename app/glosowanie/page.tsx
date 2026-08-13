"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import CategoryIcon from "../components/CategoryIcon";

type LocationSuggestion = { id: string; name: string; label: string; kind: string; lat: number; lon: number };

const DEFAULT_LOCATION = "Centrum Marszałkowska, 126/134, Marszałkowska, Centrum, Śródmieście Północne, Śródmieście, Warszawa, województwo mazowieckie, 00-008, Polska";

export default function CreateVotingRoomPage() {
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [coordinates, setCoordinates] = useState<{ lat: number; lon: number } | null>({ lat: 52.2347824, lon: 21.0094665 });
  const [radius, setRadius] = useState(3);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const skipNextSuggestion = useRef(false);

  useEffect(() => {
    if (skipNextSuggestion.current) { skipNextSuggestion.current = false; return; }
    const query = location.trim();
    if (query.length < 3 || coordinates) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggesting(true);
      try {
        const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const payload = await response.json() as { suggestions?: LocationSuggestion[] };
        setSuggestions(payload.suggestions ?? []);
        setShowSuggestions(true);
      } catch { if (!controller.signal.aborted) setSuggestions([]); }
      finally { if (!controller.signal.aborted) setSuggesting(false); }
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [location, coordinates]);

  function chooseSuggestion(item: LocationSuggestion) {
    skipNextSuggestion.current = true;
    setLocation(item.label);
    setCoordinates({ lat: item.lat, lon: item.lon });
    setSuggestions([]);
    setShowSuggestions(false);
    setError("");
  }

  async function createRoom() {
    if (location.trim().length < 3) return setError("Wpisz adres lub nazwę miejsca.");
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/voting-rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location, coordinates, radiusKm: radius }),
      });
      const payload = await response.json() as { roomId?: string; error?: string };
      if (!response.ok || !payload.roomId) throw new Error(payload.error ?? "create_failed");
      window.location.assign(`/glosowanie/${payload.roomId}?nowe=1`);
    } catch (cause) {
      setError(cause instanceof Error && cause.message !== "create_failed" ? cause.message : "Nie udało się utworzyć głosowania. Spróbuj ponownie.");
      setCreating(false);
    }
  }

  return <main className="app-shell voting-shell" aria-busy={creating}>
    {creating && <div className="search-loading-overlay" role="status" aria-live="polite"><div className="search-loading-card"><div className="search-loading-visual" aria-hidden="true"><span>✦</span></div><p className="eyebrow">TWORZĘ POKÓJ</p><h2>Przygotowuję głosowanie</h2><p>Za chwilę otrzymasz link, który możesz wkleić na Teams.</p><div className="search-loading-progress" aria-hidden="true"><span /></div></div></div>}
    <header className="topbar"><Link className="brand brand-link" href="/"><span className="brand-mark" aria-hidden="true">🍴</span><span>Co dziś jemy?</span></Link><nav className="mode-nav" aria-label="Tryb aplikacji"><Link href="/">Lokale w okolicy</Link><Link className="active" href="/glosowanie">Głosowanie grupowe</Link><Link className="drink-nav-link" href="/drinki">na drinka? - nayebka</Link></nav></header>

    <section className="voting-create-hero">
      <div><p className="eyebrow">WSPÓLNY WYBÓR NA ŻYWO</p><h1>Niech zdecyduje ekipa</h1><p>Utwórz pokój, wyślij link na Teams i obserwuj, która kuchnia wygrywa.</p></div>
      <div className="voting-hero-visual" aria-hidden="true"><span><CategoryIcon name="pizza" /></span><span><CategoryIcon name="american" /></span><span><CategoryIcon name="polish" /></span><b>?</b></div>
    </section>

    <section className="create-room-card" aria-labelledby="create-room-title">
      <div className="create-room-heading"><span>1</span><div><p className="eyebrow">USTAWIENIA POKOJU</p><h2 id="create-room-title">Gdzie dziś szukamy?</h2></div></div>
      <div className="create-room-fields">
        <div className="location-autocomplete">
          <label className="location-field"><span aria-hidden="true">●</span><input aria-label="Adres głosowania" role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions && suggestions.length > 0} aria-controls="voting-location-suggestions" value={location} placeholder="Wpisz ulicę, firmę lub miejsce" onFocus={() => suggestions.length && setShowSuggestions(true)} onChange={(event) => { setLocation(event.target.value); setCoordinates(null); setShowSuggestions(true); }} />{suggesting && <span className="suggestion-spinner" aria-label="Szukam propozycji">…</span>}</label>
          {showSuggestions && suggestions.length > 0 && <div id="voting-location-suggestions" className="suggestions-menu" role="listbox">{suggestions.map((item) => <button type="button" role="option" aria-selected="false" key={item.id} onMouseDown={(event) => { event.preventDefault(); chooseSuggestion(item); }}><span className="suggestion-icon" aria-hidden="true">⌖</span><span><strong>{item.name}</strong><small>{item.label}</small></span></button>)}</div>}
        </div>
        <label className="radius-field"><span aria-hidden="true">◎</span><span className="sr-only">Promień wyszukiwania</span><select value={radius} onChange={(event) => setRadius(Number(event.target.value))}><option value={1}>1 km</option><option value={3}>3 km</option><option value={5}>5 km</option><option value={10}>10 km</option></select></label>
      </div>
      {error && <p className="inline-alert" role="alert">{error}</p>}
      <button className="create-room-button" type="button" disabled={creating} onClick={createRoom}><span aria-hidden="true">＋</span> Utwórz głosowanie</button>
      <div className="room-rules"><span>🔗 Tylko jeden link — bez kodu i logowania</span><span>⚡ Ranking aktualizowany na żywo</span><span>🧹 Dane usuwane po 48 godzinach</span></div>
    </section>
  </main>;
}
