"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import LocationBar from "../components/LocationBar";
import CategoryIcon from "../components/CategoryIcon";
import NearbyMap from "../components/NearbyMap";
import PlaceCard from "../components/PlaceCard";
import Icon from "../components/Icon";
import { CUISINES, DRINK_CATEGORIES, NEARBY_RADIUS_OPTIONS, OTHER_CATEGORY, formatRadius, pluralPlaces } from "../lib/categories";
import { openState, type OpenState } from "../lib/openingHours";
import type { Category, Coordinates, NearbyCategoryId, NearbyPlace, PlaceFeature } from "../lib/types";

const GROUPS: Array<{ id: string; label: string; items: Array<Category<NearbyCategoryId>> }> = [
  { id: "food", label: "Jedzenie", items: [...CUISINES, OTHER_CATEGORY] },
  { id: "drinks", label: "Drinki", items: DRINK_CATEGORIES },
];
const DEFAULT_OFF: NearbyCategoryId[] = ["alcohol-shops"];
const FEATURES: Array<{ id: PlaceFeature; label: string }> = [
  { id: "outdoor", label: "Ogródek" },
  { id: "craft", label: "Kraft" },
  { id: "sports", label: "Mecze" },
];
const LIST_PAGE = 60;

function directionsUrl(place: NearbyPlace) {
  return `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`;
}

function distanceText(km: number) {
  return km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${km.toFixed(1).replace(".", ",")} km`;
}

export default function NearbyPage() {
  const [label, setLabel] = useState("");
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [center, setCenter] = useState<Coordinates | null>(null);
  const [radius, setRadius] = useState(0.5);
  const [results, setResults] = useState<NearbyPlace[]>([]);
  const [status, setStatus] = useState<"idle" | "locating" | "loading" | "done">("idle");
  const [error, setError] = useState("");
  const [disabled, setDisabled] = useState<NearbyCategoryId[]>(DEFAULT_OFF);
  const [features, setFeatures] = useState<PlaceFeature[]>([]);
  const [hideClosed, setHideClosed] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shown, setShown] = useState(LIST_PAGE);
  const [now, setNow] = useState<Date | null>(null);
  const listRef = useRef<HTMLOListElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);

  const search = useCallback(async (point: Coordinates | null, address: string, radiusKm: number) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus("loading");
    setError("");
    try {
      const response = await fetch("/api/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coordinates: point, location: address, radiusKm }),
        signal: controller.signal,
      });
      const payload = (await response.json()) as { results?: NearbyPlace[]; demoMode?: boolean; center?: Coordinates };
      setResults(payload.results ?? []);
      setCenter(payload.center ?? point);
      setSelectedId(null);
      setShown(LIST_PAGE);
      if (payload.demoMode) setError("Nie udało się pobrać lokali. Spróbuj ponownie za chwilę.");
      setStatus("done");
    } catch {
      if (controller.signal.aborted) return;
      setError("Nie udało się pobrać lokali. Spróbuj ponownie za chwilę.");
      setStatus("done");
    }
  }, []);

  const locate = useCallback(() => {
    if (!navigator.geolocation) return setError("Ta przeglądarka nie udostępnia lokalizacji. Wpisz adres.");
    setStatus("locating");
    setError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lon: coords.longitude };
        setLabel("Moja bieżąca lokalizacja");
        setCoordinates(point);
        void search(point, "", radius);
      },
      (failure) => {
        setStatus("idle");
        setError(failure.code === failure.PERMISSION_DENIED
          ? "Brak zgody na lokalizację. Możesz ją włączyć w ustawieniach przeglądarki albo wpisać adres."
          : "Nie udało się ustalić lokalizacji. Wpisz adres.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [radius, search]);

  // If the visitor already allowed location for this site, start right away.
  useEffect(() => {
    const permissions = navigator.permissions as Permissions | undefined;
    permissions?.query({ name: "geolocation" as PermissionName }).then((result) => {
      if (result.state === "granted") locate();
    }).catch(() => undefined);
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeRadius(value: number) {
    setRadius(value);
    if (coordinates || label.trim().length >= 3) void search(coordinates, label, value);
  }

  const states = useMemo(() => new Map<string, OpenState>(now ? results.map((place) => [place.id, openState(place.openingHours, now)]) : []), [results, now]);
  const afterClosed = useMemo(() => (hideClosed ? results.filter((place) => states.get(place.id)?.open !== false) : results), [results, states, hideClosed]);
  const counts = useMemo(() => {
    const map = new Map<NearbyCategoryId, number>();
    for (const place of afterClosed) for (const category of place.categories) map.set(category, (map.get(category) ?? 0) + 1);
    return map;
  }, [afterClosed]);
  const visible = useMemo(() => afterClosed.filter((place) => place.categories.some((category) => !disabled.includes(category))
    && features.every((feature) => place.features?.includes(feature))), [afterClosed, disabled, features]);
  const featureCounts = Object.fromEntries(FEATURES.map(({ id }) => [id, afterClosed.filter((place) => place.features?.includes(id)).length])) as Record<PlaceFeature, number>;
  const closedCount = results.filter((place) => states.get(place.id)?.open === false).length;
  const selected = visible.find((place) => place.id === selectedId) ?? null;

  const toggleCategory = (id: NearbyCategoryId) => setDisabled((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  const setGroup = (items: Array<Category<NearbyCategoryId>>, on: boolean) => setDisabled((current) => {
    const ids = items.map((item) => item.id);
    return on ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])];
  });

  const selectFromMap = useCallback((id: string) => {
    setSelectedId(id);
    window.setTimeout(() => {
      listRef.current?.querySelector<HTMLElement>(`[data-place="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 0);
  }, []);

  const hasSearch = status !== "idle" || results.length > 0;

  return (
    <main className="page" aria-busy={status === "loading" || status === "locating"}>
      <SiteHeader active="near" />

      <section className="hero near-hero" aria-labelledby="near-title">
        <p className="eyebrow">Blisko mnie</p>
        <h1 id="near-title" className="display display-sm">Co jest <em>obok?</em></h1>
        <p className="lede">Wszystkie lokale i bary wokół Ciebie na jednej mapie. Lokalizacja zostaje w przeglądarce, niczego nie zapisujemy.</p>
        <div className="near-actions">
          <button type="button" className="primary-button near-locate" onClick={locate} disabled={status === "locating"}>
            <Icon name="pin" /> {status === "locating" ? "Ustalam lokalizację…" : "Pokaż, co jest wokół mnie"}
          </button>
          <span className="near-or">albo wpisz adres</span>
        </div>
        <LocationBar
          label={label}
          coordinates={coordinates}
          onChange={(value, coords) => { setLabel(value); setCoordinates(coords); if (coords) void search(coords, value, radius); }}
          radius={radius}
          onRadiusChange={changeRadius}
          radiusOptions={NEARBY_RADIUS_OPTIONS}
          onSubmit={() => label.trim().length >= 3 && void search(coordinates, label, radius)}
          busy={status === "loading"}
          allowGeolocation={false}
          onError={setError}
        />
      </section>

      {error && <p className="alert" role="alert">{error}</p>}

      {hasSearch && (
        <section className="near-filters" aria-label="Filtry">
          {GROUPS.map((group) => {
            const items = group.items.filter((item) => (counts.get(item.id) ?? 0) > 0);
            if (!items.length) return null;
            const allOn = items.every((item) => !disabled.includes(item.id));
            return (
              <div className="near-group" key={group.id}>
                <div className="near-group-head">
                  <span>{group.label}</span>
                  <button type="button" className="link-button" onClick={() => setGroup(items, !allOn)}>{allOn ? "ukryj wszystkie" : "pokaż wszystkie"}</button>
                </div>
                <div className="near-chips">
                  {items.map((item) => {
                    const on = !disabled.includes(item.id);
                    return (
                      <button key={item.id} type="button" className={`cat-chip${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggleCategory(item.id)}>
                        <CategoryIcon name={item.id} className="cat-chip-icon" />
                        {item.label}
                        <span className="filter-count">{counts.get(item.id)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="near-group">
            <div className="near-group-head"><span>Teraz</span></div>
            <div className="near-chips">
              <button type="button" className={`filter-chip${hideClosed ? " is-active" : ""}`} aria-pressed={hideClosed} onClick={() => setHideClosed((value) => !value)} title="Ukrywa miejsca, które według godzin otwarcia są teraz zamknięte. Miejsca bez godzin zostają.">
                <span className="open-dot" aria-hidden="true" /> Ukryj zamknięte {closedCount > 0 && <span className="filter-count">{closedCount}</span>}
              </button>
              {FEATURES.filter(({ id }) => featureCounts[id] > 0 || features.includes(id)).map(({ id, label: featureLabel }) => (
                <button key={id} type="button" className={`filter-chip${features.includes(id) ? " is-active" : ""}`} aria-pressed={features.includes(id)} onClick={() => setFeatures((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))}>
                  {featureLabel} <span className="filter-count">{featureCounts[id]}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {hasSearch && (
        <section className="explorer near-explorer" aria-label="Lokale w pobliżu">
          <div className="explorer-list">
            <div className="explorer-head">
              <div>
                <p className="eyebrow">W promieniu {formatRadius(radius)}</p>
                <h2 aria-live="polite">{status === "loading" || status === "locating" ? "Szukamy…" : pluralPlaces(visible.length)}</h2>
              </div>
            </div>
            {(status === "loading" || status === "locating") && (
              <div className="skeletons" aria-hidden="true">{[0, 1, 2, 3].map((row) => <div className="skeleton" key={row} style={{ ["--i" as string]: row }} />)}</div>
            )}
            {status === "done" && visible.length === 0 && (
              <div className="empty">
                <span className="empty-arrow" aria-hidden="true">∅</span>
                <h3>Nic tu nie pasuje</h3>
                <p>{results.length ? "Włącz więcej kategorii albo wyłącz „Ukryj zamknięte”." : "Zwiększ promień albo wpisz inny adres."}</p>
              </div>
            )}
            {status === "done" && visible.length > 0 && (
              <ol className="place-list" ref={listRef}>
                {visible.slice(0, Math.max(shown, visible.findIndex((place) => place.id === selectedId) + 1)).map((place, index) => {
                  const state = states.get(place.id);
                  return (
                    <li key={place.id} data-place={place.id} className={`place-card near-card${place.id === selectedId ? " is-focused" : ""}`} style={{ ["--i" as string]: Math.min(index, 12) }}>
                      <button type="button" className="place-main near-main" onClick={() => setSelectedId(place.id)} aria-label={`Pokaż ${place.name} na mapie`}>
                        <CategoryIcon name={place.cuisine} className="near-plate" />
                        <span className="place-text">
                          <strong>
                            <span className="place-name">{place.name}</span>
                            {place.website && <Icon name="globe" size={14} className="place-has" />}
                            {place.phone && <Icon name="phone" size={14} className="place-has" />}
                          </strong>
                          <small>
                            {state && <span className={`open-state${state.open ? " is-open" : ""}`}>{state.label} · </span>}
                            {place.cuisineLabel}
                          </small>
                        </span>
                      </button>
                      <div className="place-meta">
                        <span className="place-distance">{distanceText(place.distanceKm)}</span>
                        <a href={directionsUrl(place)} target="_blank" rel="noreferrer" className="place-route">Trasa ↗</a>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {status === "done" && visible.length > shown && (
              <button type="button" className="ghost-button near-more" onClick={() => setShown((value) => value + LIST_PAGE)}>
                Pokaż kolejne ({visible.length - shown})
              </button>
            )}
          </div>

          <aside className="explorer-map" aria-label="Mapa">
            <div className="map-frame">
              <NearbyMap places={visible} center={center} radiusKm={radius} selectedId={selected?.id ?? null} onSelect={selectFromMap} />
              {!center && <div className="map-hint" aria-hidden="true">Ustalam, gdzie jesteś…</div>}
            </div>
            {selected && <PlaceCard key={selected.id} place={selected} state={states.get(selected.id) ?? null} now={now} directionsUrl={directionsUrl(selected)} />}
          </aside>
        </section>
      )}

      <SiteFooter />
    </main>
  );
}
