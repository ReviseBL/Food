"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import InteractiveMap from "../../components/InteractiveMap";
import CategoryIcon from "../../components/CategoryIcon";
import type { Restaurant } from "../../page";

type CuisineId = "pizza" | "american" | "italian" | "kebab" | "asian" | "indian" | "georgian" | "polish" | "vege";
type Room = { id: string; location: string; coordinates: { lat: number; lon: number } | null; radiusKm: number; createdAt: number; expiresAt: number };
type RankingItem = { cuisine: CuisineId; score: number; firstVotes: number; secondVotes: number };
type RoomPayload = { room: Room; votesCount: number; participantNames: string[]; ranking: RankingItem[]; leaders: CuisineId[]; ownVote: { participantName: string; firstChoice: CuisineId; secondChoice: CuisineId | null } | null };

const CUISINES: Array<{ id: CuisineId; label: string; description: string }> = [
  { id: "pizza", label: "Pizza", description: "Pizzerie i lokale z pizzą" },
  { id: "american", label: "Amerykańska", description: "Burgery, BBQ i steki" },
  { id: "italian", label: "Włoska", description: "Pasta i trattorie" },
  { id: "kebab", label: "Kebab", description: "Kebab, gyros i doner" },
  { id: "asian", label: "Azjatycka", description: "Sushi, ramen i tajska" },
  { id: "indian", label: "Hinduska / indyjska", description: "Curry, tandoori i biryani" },
  { id: "georgian", label: "Gruzińska", description: "Chinkali, chaczapuri i lobio" },
  { id: "polish", label: "Polska", description: "Kuchnia polska i regionalna" },
  { id: "vege", label: "Wege", description: "Roślinna i wegetariańska" },
];

function cuisineMeta(id: CuisineId) { return CUISINES.find((item) => item.id === id) ?? CUISINES[0]; }
function createParticipantId() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

export default function VotingRoomPage() {
  const params = useParams<{ roomId: string }>();
  const searchParams = useSearchParams();
  const roomId = params.roomId;
  const [participantId, setParticipantId] = useState("");
  const [data, setData] = useState<RoomPayload | null>(null);
  const [name, setName] = useState("");
  const [firstChoice, setFirstChoice] = useState<CuisineId | null>(null);
  const [secondChoice, setSecondChoice] = useState<CuisineId | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const formHydrated = useRef(false);
  const focused = restaurants.find((item) => item.id === focusedId) ?? restaurants[0];
  const selectRestaurant = useCallback((id: string) => setFocusedId(id), []);

  useEffect(() => {
    const storageKey = `food-voter:${roomId}`;
    const timer = window.setTimeout(() => {
      let id = window.localStorage.getItem(storageKey);
      if (!id) { id = createParticipantId(); window.localStorage.setItem(storageKey, id); }
      setParticipantId(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [roomId]);

  const loadRoom = useCallback(async (silent = false) => {
    if (!participantId) return;
    try {
      const response = await fetch(`/api/voting-rooms/${roomId}?participantId=${encodeURIComponent(participantId)}`, { cache: "no-store" });
      const payload = await response.json() as RoomPayload & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Nie udało się pobrać głosowania.");
      setData(payload);
      setError("");
      if (!formHydrated.current && payload.ownVote) {
        setName(payload.ownVote.participantName);
        setFirstChoice(payload.ownVote.firstChoice);
        setSecondChoice(payload.ownVote.secondChoice);
        formHydrated.current = true;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Nie udało się pobrać głosowania.");
    } finally { if (!silent) setLoading(false); }
  }, [participantId, roomId]);

  useEffect(() => {
    if (!participantId) return;
    const kickoff = window.setTimeout(() => loadRoom(), 0);
    const timer = window.setInterval(() => loadRoom(true), 2500);
    return () => { window.clearTimeout(kickoff); window.clearInterval(timer); };
  }, [participantId, loadRoom]);

  const leaderSignature = data?.leaders.slice().sort().join(",") ?? "";
  const roomLocation = data?.room.location ?? "";
  const roomRadiusKm = data?.room.radiusKm ?? 0;
  const roomLatitude = data?.room.coordinates?.lat;
  const roomLongitude = data?.room.coordinates?.lon;
  useEffect(() => {
    if (!leaderSignature || !roomLocation || !roomRadiusKm) return;
    const controller = new AbortController();
    const kickoff = window.setTimeout(() => {
      setRestaurantsLoading(true);
      setFocusedId(null);
      fetch("/api/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: roomLocation,
          coordinates: roomLatitude !== undefined && roomLongitude !== undefined
            ? { lat: roomLatitude, lon: roomLongitude }
            : null,
          radiusKm: roomRadiusKm,
          cuisines: leaderSignature.split(","),
        }),
        signal: controller.signal,
      }).then(async (response) => {
        const payload = await response.json() as { results?: Restaurant[] };
        if (!response.ok) throw new Error("search_failed");
        setRestaurants(payload.results ?? []);
      }).catch(() => { if (!controller.signal.aborted) setRestaurants([]); })
        .finally(() => { if (!controller.signal.aborted) setRestaurantsLoading(false); });
    }, 0);
    return () => {
      window.clearTimeout(kickoff);
      controller.abort();
    };
  }, [leaderSignature, roomLatitude, roomLocation, roomLongitude, roomRadiusKm]);

  function chooseCuisine(id: CuisineId) {
    setSavedMessage("");
    if (firstChoice === id) {
      setFirstChoice(secondChoice);
      setSecondChoice(null);
    } else if (secondChoice === id) {
      setSecondChoice(null);
    } else if (!firstChoice) {
      setFirstChoice(id);
    } else if (!secondChoice) {
      setSecondChoice(id);
    } else {
      setSecondChoice(id);
    }
  }

  async function saveVote() {
    if (!name.trim()) return setError("Wpisz imię lub pseudonim.");
    if (!firstChoice) return setError("Wybierz przynajmniej jedną kuchnię.");
    setSaving(true);
    setError("");
    setSavedMessage("");
    try {
      const response = await fetch(`/api/voting-rooms/${roomId}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId, participantName: name, firstChoice, secondChoice }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Nie udało się zapisać głosu.");
      formHydrated.current = true;
      setSavedMessage(data?.ownVote ? "Twój głos został zaktualizowany." : "Twój głos został zapisany!");
      await loadRoom(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Nie udało się zapisać głosu."); }
    finally { setSaving(false); }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.origin + `/glosowanie/${roomId}`); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { setError("Nie udało się skopiować linku. Skopiuj adres z paska przeglądarki."); }
  }

  const shareUrl = typeof window === "undefined" ? "" : window.location.origin + `/glosowanie/${roomId}`;
  const maxScore = useMemo(() => Math.max(1, ...(data?.ranking.map((item) => item.score) ?? [1])), [data?.ranking]);
  const expiresLabel = data?.room ? new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(data.room.expiresAt) : "";
  const isNewRoom = searchParams.get("nowe") === "1";

  if (loading) return <main className="app-shell voting-shell"><div className="search-loading-overlay static-loading" role="status"><div className="search-loading-card"><div className="search-loading-visual" aria-hidden="true"><span>✦</span></div><p className="eyebrow">DOŁĄCZAM DO POKOJU</p><h2>Pobieram głosowanie</h2><div className="search-loading-progress" aria-hidden="true"><span /></div></div></div></main>;

  if (!data) return <main className="app-shell voting-shell"><header className="topbar"><Link className="brand brand-link" href="/"><span className="brand-mark">🍴</span><span>Co dziś jemy?</span></Link></header><section className="expired-room"><span>⌛</span><h1>To głosowanie wygasło</h1><p>{error || "Pokój nie istnieje albo jego dane zostały już usunięte."}</p><Link href="/glosowanie">Utwórz nowe głosowanie</Link></section></main>;

  return <main className="app-shell voting-shell">
    <header className="topbar"><Link className="brand brand-link" href="/"><span className="brand-mark" aria-hidden="true">🍴</span><span>Co dziś jemy?</span></Link><nav className="mode-nav" aria-label="Tryb aplikacji"><Link href="/">Lokale w okolicy</Link><Link className="active" href="/glosowanie">Głosowanie grupowe</Link><Link className="drink-nav-link" href="/drinki">na drinka? - nayebka</Link></nav></header>

    <section className="room-topline">
      <div><p className="eyebrow"><span className="live-dot" aria-hidden="true" /> GŁOSOWANIE NA ŻYWO</p><h1>Na co dziś idziemy?</h1><p>📍 {data.room.location} <b>• do {data.room.radiusKm} km</b></p></div>
      <button className="share-room-button" type="button" onClick={copyLink}>{copied ? "✓ Link skopiowany" : "🔗 Skopiuj link dla ekipy"}</button>
    </section>

    {isNewRoom && <section className="new-room-banner"><div><span>🎉</span><div><strong>Pokój gotowy!</strong><p>Wyślij poniższy link na Teams. Nie potrzeba żadnego kodu ani logowania.</p></div></div><button type="button" onClick={copyLink}>{copied ? "Skopiowano ✓" : "Kopiuj link"}</button><code>{shareUrl}</code></section>}

    <section className="live-voting-grid">
      <div className="vote-panel">
        <div className="vote-panel-heading"><div><p className="eyebrow">TWÓJ GŁOS</p><h2>Wybierz maksymalnie dwie kuchnie</h2></div><span><b>1.</b> wybór = 2 pkt<br/><b>2.</b> wybór = 1 pkt</span></div>
        <label className="voter-name"><span>Jak masz na imię?</span><input value={name} maxLength={40} placeholder="Imię lub pseudonim" onChange={(event) => { setName(event.target.value); setSavedMessage(""); }} /></label>
        <div className="vote-cuisine-grid">{CUISINES.map((item) => {
          const position = firstChoice === item.id ? 1 : secondChoice === item.id ? 2 : null;
          return <button type="button" key={item.id} className={`vote-cuisine-card ${position ? "chosen" : ""} choice-${position ?? 0}`} onClick={() => chooseCuisine(item.id)} aria-pressed={Boolean(position)}><CategoryIcon name={item.id} /><span><strong>{item.label}</strong><small>{item.description}</small></span>{position && <b className="choice-badge">{position}</b>}</button>;
        })}</div>
        {error && <p className="inline-alert vote-alert" role="alert">{error}</p>}
        {savedMessage && <p className="vote-saved" role="status">✓ {savedMessage}</p>}
        <button className="save-vote-button" type="button" disabled={saving || !firstChoice || !name.trim()} onClick={saveVote}>{saving ? "Zapisuję…" : data.ownVote ? "Zaktualizuj mój głos" : "Oddaj mój głos"}</button>
        <p className="vote-privacy">Twój głos możesz później zmienić na tym urządzeniu.</p>
      </div>

      <aside className="ranking-panel" aria-live="polite">
        <div className="ranking-heading"><div><p className="eyebrow"><span className="live-dot" aria-hidden="true" /> WYNIKI LIVE</p><h2>{data.votesCount ? `${data.votesCount} ${data.votesCount === 1 ? "osoba zagłosowała" : "osób zagłosowało"}` : "Czekamy na pierwszy głos"}</h2></div><span>odświeżane automatycznie</span></div>
        <div className="ranking-list">{data.ranking.map((item, index) => {
          const meta = cuisineMeta(item.cuisine);
          const isLeader = data.leaders.includes(item.cuisine);
          return <div className={`ranking-row ${isLeader ? "leader" : ""}`} key={item.cuisine}><span className="ranking-position">{index + 1}</span><CategoryIcon name={meta.id} className="ranking-icon" /><div><strong>{meta.label}{isLeader && <small> PROWADZI</small>}</strong><span className="ranking-track"><i style={{ width: `${item.score ? Math.max(8, item.score / maxScore * 100) : 0}%` }} /></span></div><b>{item.score} pkt</b></div>;
        })}</div>
        {data.participantNames.length > 0 && <div className="participant-list"><small>ZAGŁOSOWALI</small><div>{data.participantNames.map((participant, index) => <span key={`${participant}-${index}`}>{participant.slice(0, 1).toUpperCase()}<em>{participant}</em></span>)}</div></div>}
        <p className="room-expiry">🧹 Głosowanie i zapisane dane wygasną {expiresLabel}.</p>
      </aside>
    </section>

    {data.leaders.length > 0 && <section className="winning-restaurants">
      <div className="winning-heading"><div><p className="eyebrow">{data.leaders.length > 1 ? "REMIS NA PROWADZENIU" : "AKTUALNIE WYGRYWA"}</p><h2 className="winning-cuisines">{data.leaders.map((id, index) => <span className="winning-cuisine" key={id}>{index > 0 && <b aria-hidden="true">+</b>}<CategoryIcon name={id} />{cuisineMeta(id).label}</span>)}</h2><p>{data.leaders.length > 1 ? "Pokazujemy lokale ze wszystkich remisujących kategorii." : "Oto lokale z kuchnią, która obecnie prowadzi."}</p></div><span className="live-results-note"><i /> lista zmienia się razem z wynikiem</span></div>
      {restaurantsLoading ? <div className="room-results-loading" role="status"><span className="mini-loader" aria-hidden="true"/><strong>Szukam lokali prowadzącej kuchni…</strong></div> : <div className="room-results-grid">
        <div className="places-column room-places"><div className="places-heading"><div><p className="eyebrow">LOKALE W OKOLICY</p><h2>{restaurants.length} znalezionych miejsc</h2></div><span>do {data.room.radiusKm} km</span></div>{!restaurants.length && <div className="empty-state"><span>⌖</span><h3>Brak lokali w tej kategorii</h3><p>Ranking działa — spróbuj zwiększyć promień w nowym pokoju.</p></div>}<div className="long-result-list">{restaurants.map((restaurant, index) => <article className={`place-card ${focused?.id === restaurant.id ? "focused" : ""}`} key={restaurant.id} onClick={() => setFocusedId(restaurant.id)}><button className="place-main" type="button" onClick={() => setFocusedId(restaurant.id)}><span className="place-index">{index + 1}</span><CategoryIcon name={restaurant.cuisine} className="place-icon" /><span className="place-copy"><strong>{restaurant.name}</strong><small>{restaurant.cuisineLabel} • {restaurant.address}</small></span></button><div className="place-side"><span className="price-tier">{restaurant.priceTier}</span><strong>{restaurant.distanceKm.toFixed(1).replace(".", ",")} km</strong><a href={`https://www.google.com/maps/search/?api=1&query=${restaurant.latitude},${restaurant.longitude}`} target="_blank" rel="noreferrer">Trasa ↗</a></div></article>)}</div></div>
        <aside className="map-column room-map" aria-label="Mapa lokali"><div className="map-heading"><div><strong>Interaktywna mapa lokali</strong><span>{restaurants.length} punktów na mapie</span></div><span aria-hidden="true">⌖</span></div><div className="map-stage"><InteractiveMap results={restaurants} focusedId={focused?.id ?? null} onSelect={selectRestaurant} /></div>{focused && <div className="map-selection"><CategoryIcon name={focused.cuisine} className="place-icon" /><div className="map-selection-copy"><small>WYBRANY LOKAL</small>{focused.website ? <a className="map-selection-name" href={focused.website} target="_blank" rel="noreferrer">{focused.name} ↗</a> : <strong>{focused.name}</strong>}<span className="map-selection-address">{focused.distanceKm.toFixed(1).replace(".", ",")} km • {focused.address}</span><div className="map-selection-details">{focused.openingHours && <span>🕒 {focused.openingHours}</span>}{focused.phone && <a href={`tel:${focused.phone.replace(/[^\d+]/g, "")}`}>☎ {focused.phone}</a>}{focused.website && <a href={focused.website} target="_blank" rel="noreferrer">Strona lokalu ↗</a>}{!focused.openingHours && !focused.phone && !focused.website && <span>Brak dodatkowych danych kontaktowych</span>}</div></div></div>}</aside>
      </div>}
    </section>}

    <footer className="data-attribution" aria-label="Źródła mapy i danych"><p>Mapa: <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> i <a href="https://maplibre.org/" target="_blank" rel="noreferrer">MapLibre</a> • dane mapowe © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p><p>Informacje o lokalach: OpenStreetMap, Nominatim i Wikidata. Dane pokoju są automatycznie usuwane po 48 godzinach.</p></footer>
  </main>;
}
