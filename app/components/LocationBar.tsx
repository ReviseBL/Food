"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { RADIUS_OPTIONS, formatRadius } from "../lib/categories";
import type { Coordinates, LocationSuggestion } from "../lib/types";

type Props = {
  label: string;
  coordinates: Coordinates | null;
  onChange: (label: string, coordinates: Coordinates | null) => void;
  radius: number;
  onRadiusChange: (radius: number) => void;
  onSubmit?: () => void;
  submitLabel?: string;
  busy?: boolean;
  allowGeolocation?: boolean;
  onError?: (message: string) => void;
  radiusOptions?: readonly number[];
};

const BUSINESS_KIND = /(restaurant|cafe|fast_food|shop|office|company|bar|pub)/i;

export default function LocationBar({ label, coordinates, onChange, radius, onRadiusChange, onSubmit, submitLabel = "Szukaj", busy, allowGeolocation = true, onError, radiusOptions = RADIUS_OPTIONS }: Props) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [suggesting, setSuggesting] = useState(false);
  const [locating, setLocating] = useState(false);
  const lastKnown = useRef<Coordinates | null>(coordinates);

  useEffect(() => {
    if (coordinates) lastKnown.current = coordinates;
  }, [coordinates]);

  useEffect(() => {
    const query = label.trim();
    if (query.length < 3 || coordinates) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggesting(true);
      try {
        const near = lastKnown.current ? `&lat=${lastKnown.current.lat}&lon=${lastKnown.current.lon}` : "";
        const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}${near}`, { signal: controller.signal });
        const payload = (await response.json()) as { suggestions?: LocationSuggestion[] };
        setSuggestions(payload.suggestions ?? []);
        setActive(-1);
        setOpen(true);
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggesting(false);
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [label, coordinates]);

  function choose(item: LocationSuggestion) {
    onChange(item.label, { lat: item.lat, lon: item.lon });
    setSuggestions([]);
    setOpen(false);
    setActive(-1);
  }

  function locate() {
    if (!navigator.geolocation) return onError?.("Ta przeglądarka nie udostępnia lokalizacji. Wpisz adres.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        onChange("Moja bieżąca lokalizacja", { lat: coords.latitude, lon: coords.longitude });
        setSuggestions([]);
        setOpen(false);
      },
      () => {
        setLocating(false);
        onError?.("Nie udało się pobrać lokalizacji. Wpisz adres ręcznie.");
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    const visible = open && suggestions.length > 0;
    if (event.key === "ArrowDown" && visible) {
      event.preventDefault();
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && visible) {
      event.preventDefault();
      setActive((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (visible && active >= 0) choose(suggestions[active]);
      else if (visible && !coordinates) choose(suggestions[0]);
      else onSubmit?.();
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && suggestions.length > 0;

  return (
    <div className="location-bar" role="search">
      <div className="location-input-wrap">
        <svg className="location-pin" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" fill="currentColor" /></svg>
        <input
          className="location-input"
          aria-label="Adres, firma lub nazwa miejsca"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          placeholder="Ulica, biuro albo nazwa miejsca"
          value={label}
          autoComplete="off"
          spellCheck={false}
          onFocus={(event) => { event.currentTarget.select(); if (suggestions.length) setOpen(true); }}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={handleKey}
          onChange={(event) => {
            const value = event.target.value;
            onChange(value, null);
            setOpen(true);
            if (value.trim().length < 3) setSuggestions([]);
          }}
        />
        {suggesting && <span className="mini-spinner" role="status" aria-label="Szukam adresów" />}
        {allowGeolocation && (
          <button type="button" className="locate-button" onClick={locate} disabled={locating} aria-label="Użyj mojej lokalizacji" title="Użyj mojej lokalizacji">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm9 3h-2.07A7 7 0 0 0 13 5.07V3h-2v2.07A7 7 0 0 0 5.07 11H3v2h2.07A7 7 0 0 0 11 18.93V21h2v-2.07A7 7 0 0 0 18.93 13H21Zm-9 6a5 5 0 1 1 0-10 5 5 0 0 1 0 10Z" fill="currentColor" /></svg>
          </button>
        )}
        {showList && (
          <ul id={listId} className="suggestions" role="listbox" aria-label="Propozycje adresów">
            {suggestions.map((item, index) => (
              <li
                key={item.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? "is-active" : undefined}
                onMouseDown={(event) => { event.preventDefault(); choose(item); }}
                onMouseEnter={() => setActive(index)}
              >
                <span className="suggestion-kind" aria-hidden="true">{BUSINESS_KIND.test(item.kind) ? "◆" : "●"}</span>
                <span className="suggestion-text"><strong>{item.name}</strong><small>{item.label}</small></span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="radius-group" role="radiogroup" aria-label="Promień wyszukiwania">
        {radiusOptions.map((value) => {
          const [amount, unit] = formatRadius(value).split(" ");
          return (
            <button key={value} type="button" role="radio" aria-checked={radius === value} className={radius === value ? "is-active" : undefined} onClick={() => onRadiusChange(value)}>
              {amount}<span> {unit}</span>
            </button>
          );
        })}
      </div>

      {onSubmit && (
        <button type="button" className="primary-button" onClick={onSubmit} disabled={busy}>
          {busy ? "Chwila…" : submitLabel}
        </button>
      )}
    </div>
  );
}
