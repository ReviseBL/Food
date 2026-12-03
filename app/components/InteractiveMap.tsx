"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { LngLatBounds, Map, Marker } from "maplibre-gl";

type MapPlace = {
  id: string;
  name: string;
  distanceKm: number;
  latitude: number;
  longitude: number;
  priceTier: "$" | "$$" | "$$$";
};

type Props = {
  results: MapPlace[];
  focusedId: string | null;
  onSelect: (id: string) => void;
  variant?: "light" | "dark";
};

const STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

export default function InteractiveMap({ results, focusedId, onSelect, variant = "light" }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Array<{ id: string; marker: Marker; element: HTMLButtonElement }>>([]);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let map: Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLES[variant === "dark" || window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"],
        center: [21.0122, 52.2297],
        zoom: 12,
        attributionControl: false,
        cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
      });
    } catch {
      window.setTimeout(() => setMapUnavailable(true), 0);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    mapRef.current = map;
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(containerRef.current);
    return () => {
      resize.disconnect();
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // The style is fixed for the lifetime of a page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current = [];
    if (!results.length) return;

    const bounds = new LngLatBounds();
    results.forEach((place, index) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "map-marker";
      element.textContent = String(index + 1);
      element.setAttribute("aria-label", `${index + 1}. ${place.name}`);
      element.title = place.name;
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelect(place.id);
      });
      const marker = new Marker({ element, anchor: "center" })
        .setLngLat([place.longitude, place.latitude])
        .addTo(map);
      markersRef.current.push({ id: place.id, marker, element });
      bounds.extend([place.longitude, place.latitude]);
    });
    map.fitBounds(bounds, { padding: { top: 60, right: 50, bottom: 170, left: 50 }, maxZoom: 15, duration: 600 });
  }, [results, onSelect]);

  useEffect(() => {
    markersRef.current.forEach(({ id, element }) => element.classList.toggle("is-active", id === focusedId));
    const selected = results.find((item) => item.id === focusedId);
    const map = mapRef.current;
    if (selected && map) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.easeTo({ center: [selected.longitude, selected.latitude], zoom: Math.max(map.getZoom(), 14), duration: reduce ? 0 : 450, offset: [0, -50] });
    }
  }, [focusedId, results]);

  if (mapUnavailable) return <div className="map-unavailable" role="status"><p>Mapa nie działa w tej przeglądarce. Lista lokali działa normalnie.</p></div>;
  return <div ref={containerRef} className="interactive-map" aria-label="Interaktywna mapa znalezionych lokali" />;
}
