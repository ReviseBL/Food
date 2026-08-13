"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { LngLatBounds, Map, Marker, Popup } from "maplibre-gl";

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
};

export default function InteractiveMap({ results, focusedId, onSelect }: Props) {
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
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [21.0013, 52.1847],
        zoom: 12,
        attributionControl: false,
      });
    } catch {
      window.setTimeout(() => setMapUnavailable(true), 0);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;
    return () => {
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current = [];
    if (!results.length) return;

    const bounds = new LngLatBounds();
    results.forEach((restaurant, index) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "map-marker";
      element.textContent = String(index + 1);
      element.setAttribute("aria-label", `Wybierz ${restaurant.name}`);
      element.addEventListener("click", () => onSelect(restaurant.id));
      const popup = new Popup({ offset: 20, closeButton: false }).setHTML(
        `<strong>${restaurant.name.replace(/[<>&]/g, "")}</strong><br><small>${restaurant.distanceKm.toFixed(1).replace(".", ",")} km • ${restaurant.priceTier}</small>`,
      );
      const marker = new Marker({ element, anchor: "bottom" })
        .setLngLat([restaurant.longitude, restaurant.latitude])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push({ id: restaurant.id, marker, element });
      bounds.extend([restaurant.longitude, restaurant.latitude]);
    });
    map.fitBounds(bounds, { padding: 54, maxZoom: 15, duration: 500 });
  }, [results, onSelect]);

  useEffect(() => {
    markersRef.current.forEach(({ id, element }) => element.classList.toggle("active", id === focusedId));
    const selected = results.find((item) => item.id === focusedId);
    if (selected && mapRef.current) mapRef.current.easeTo({ center: [selected.longitude, selected.latitude], zoom: Math.max(mapRef.current.getZoom(), 14), duration: 450 });
  }, [focusedId, results]);

  if (mapUnavailable) return <div className="map-unavailable" role="status"><span aria-hidden="true">🗺️</span><p>Mapa nie jest dostępna w tej przeglądarce. Lista lokali nadal działa.</p></div>;
  return <div ref={containerRef} className="interactive-map" aria-label="Interaktywna mapa znalezionych lokali" />;
}
