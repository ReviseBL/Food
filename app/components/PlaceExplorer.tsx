"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import InteractiveMap from "./InteractiveMap";
import CategoryIcon from "./CategoryIcon";
import PlaceCard from "./PlaceCard";
import Icon from "./Icon";
import { formatKm, pluralPlaces } from "../lib/categories";
import { openState, type OpenState } from "../lib/openingHours";
import type { Place, PlaceFeature } from "../lib/types";

type Props = {
  results: Place[];
  status: "idle" | "loading" | "done";
  heading: string;
  radius: number;
  loadingIcon: string;
  loadingCopy: string[];
  loadingDetail?: string;
  onCancel?: () => void;
  idleTitle: string;
  idleText: string;
  emptyText: string;
};

type FilterId = "open" | PlaceFeature;
const FEATURE_FILTERS: Array<{ id: PlaceFeature; label: string; title: string }> = [
  { id: "outdoor", label: "Ogródek", title: "Miejsca ze stolikami na zewnątrz" },
  { id: "craft", label: "Kraft", title: "Piwo kraftowe, multitapy i browary" },
  { id: "sports", label: "Mecze", title: "Transmisje sportowe" },
];

function directionsUrl(place: Place) {
  return `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`;
}

export default function PlaceExplorer({ results, status, heading, radius, loadingIcon, loadingCopy, loadingDetail, onCancel, idleTitle, idleText, emptyText }: Props) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const listRef = useRef<HTMLOListElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [filters, setFilters] = useState<FilterId[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  const loading = status === "loading";

  useEffect(() => {
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);

  const states = new Map<string, OpenState>(now ? results.map((place) => [place.id, openState(place.openingHours, now)]) : []);
  const knownCount = [...states.values()].filter(Boolean).length;
  const openCount = [...states.values()].filter((state) => state?.open).length;
  const featureCounts = Object.fromEntries(FEATURE_FILTERS.map(({ id }) => [id, results.filter((place) => place.features?.includes(id)).length])) as Record<PlaceFeature, number>;
  const passes = (place: Place) => filters.every((filter) => (filter === "open" ? states.get(place.id)?.open : place.features?.includes(filter)));
  const visible = loading ? [] : filters.length ? results.filter(passes) : results;
  const toggle = (id: FilterId) => setFilters((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  const focused = visible.find((item) => item.id === focusedId) ?? visible[0];

  useEffect(() => {
    if (!loading) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 3200);
    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!loading || !section) return;
    if (section.getBoundingClientRect().top > window.innerHeight * 0.72) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: section.getBoundingClientRect().top - 140, behavior: reduce ? "auto" : "smooth" });
    }
  }, [loading]);

  useEffect(() => {
    if (!loading || !onCancel) return;
    const handleEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [loading, onCancel]);

  const selectFromMap = useCallback((id: string) => {
    setFocusedId(id);
    const card = listRef.current?.querySelector<HTMLElement>(`[data-place="${CSS.escape(id)}"]`);
    card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const countLabel = status === "done" ? pluralPlaces(visible.length) : status === "loading" ? "Szukamy…" : idleTitle;

  return (
    <section className="explorer" aria-label="Wyniki wyszukiwania" ref={sectionRef}>
      <div className="explorer-list">
        <div className="explorer-head">
          <div>
            <p className="eyebrow">{heading}</p>
            <h2 aria-live="polite">{countLabel}</h2>
          </div>
          <div className="explorer-tools">
            {status === "done" && (knownCount > 0 || filters.includes("open")) && (
              <button type="button" className={`filter-chip${filters.includes("open") ? " is-active" : ""}`} aria-pressed={filters.includes("open")} onClick={() => toggle("open")} title={`Godziny otwarcia znamy dla ${knownCount} z ${results.length} miejsc`}>
                <span className="open-dot" aria-hidden="true" /> Otwarte teraz <span className="filter-count">{openCount}</span>
              </button>
            )}
            {status === "done" && FEATURE_FILTERS.filter(({ id }) => featureCounts[id] > 0 || filters.includes(id)).map(({ id, label, title }) => (
              <button key={id} type="button" className={`filter-chip${filters.includes(id) ? " is-active" : ""}`} aria-pressed={filters.includes(id)} onClick={() => toggle(id)} title={title}>
                {label} <span className="filter-count">{featureCounts[id]}</span>
              </button>
            ))}
            <span className="pill-muted">do {radius} km</span>
          </div>
        </div>

        {loading && (
          <div className="kitchen" role="status">
            <div className="kitchen-plate" aria-hidden="true"><CategoryIcon name={loadingIcon} /></div>
            <div className="kitchen-copy">
              <strong aria-live="polite">{loadingCopy[tick % loadingCopy.length]}</strong>
              {loadingDetail && <span>{loadingDetail}</span>}
            </div>
            {onCancel && <button type="button" className="ghost-button" onClick={onCancel}>Anuluj <kbd>Esc</kbd></button>}
          </div>
        )}
        {loading && (
          <div className="skeletons" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((row) => <div className="skeleton" key={row} style={{ ["--i" as string]: row }} />)}
          </div>
        )}

        {status === "idle" && (
          <div className="empty">
            <span className="empty-arrow" aria-hidden="true">↑</span>
            <p>{idleText}</p>
          </div>
        )}
        {status === "done" && results.length > 0 && visible.length === 0 && (
          <div className="empty">
            <span className="empty-arrow" aria-hidden="true">☾</span>
            <h3>Nic nie pasuje do filtrów</h3>
            <p>Wyłącz któryś z filtrów, żeby zobaczyć więcej miejsc.</p>
          </div>
        )}
        {status === "done" && results.length === 0 && (
          <div className="empty">
            <span className="empty-arrow" aria-hidden="true">∅</span>
            <h3>Nic tu nie znaleźliśmy</h3>
            <p>{emptyText}</p>
          </div>
        )}

        {visible.length > 0 && (
          <ol className="place-list" ref={listRef}>
            {visible.map((place, index) => (
              <li key={place.id} data-place={place.id} className={`place-card${focused?.id === place.id ? " is-focused" : ""}`} style={{ ["--i" as string]: Math.min(index, 12) }}>
                <button type="button" className="place-main" onClick={() => setFocusedId(place.id)} aria-label={`Pokaż ${place.name} na mapie`}>
                  <span className="place-num">{index + 1}</span>
                  <span className="place-text">
                    <strong>
                      <span className="place-name">{place.name}</span>
                      {place.website && <Icon name="globe" size={14} className="place-has" />}
                      {place.phone && <Icon name="phone" size={14} className="place-has" />}
                    </strong>
                    <small>
                      {states.get(place.id) && <span className={`open-state${states.get(place.id)?.open ? " is-open" : ""}`}>{states.get(place.id)?.label} · </span>}
                      {place.cuisineLabel}{place.address ? ` · ${place.address}` : ""}
                    </small>
                  </span>
                </button>
                <div className="place-meta">
                  <span className="place-distance">{formatKm(place.distanceKm)}</span>
                  <span className={`place-price${place.priceSource === "estimate" ? " is-estimate" : ""}`} title={place.priceSource === "osm" ? "Poziom cen z OpenStreetMap" : "Orientacyjny poziom cen na podstawie typu lokalu"}>
                    {place.priceTier}
                  </span>
                  <a href={directionsUrl(place)} target="_blank" rel="noreferrer" className="place-route">Trasa ↗</a>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <aside className="explorer-map" aria-label="Mapa lokali">
        <div className="map-frame">
          <InteractiveMap results={visible} focusedId={focused?.id ?? null} onSelect={selectFromMap} />
          {!visible.length && <div className="map-hint" aria-hidden="true">{loading ? "Szukamy punktów…" : "Punkty pojawią się po wyborze kategorii"}</div>}
        </div>
        {focused && <PlaceCard key={focused.id} place={focused} state={states.get(focused.id) ?? null} now={now} directionsUrl={directionsUrl(focused)} />}
      </aside>
    </section>
  );
}
