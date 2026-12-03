"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { LngLatBounds, Map, Marker, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import { CATEGORY_ICON_PATHS } from "./CategoryIcon";
import type { NearbyPlace } from "../lib/types";

type Props = {
  places: NearbyPlace[];
  center: { lat: number; lon: number } | null;
  radiusKm: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const PLATE = 36; // css px
const PLATE_SELECTED = 50;

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

/** Draws a category sticker on a small white plate, like the plates in the picker. */
function plate(image: HTMLImageElement, size: number, selected: boolean) {
  const ratio = 2;
  const pad = 6;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = (size + pad * 2) * ratio;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.scale(ratio, ratio);
  const c = size / 2 + pad;
  ctx.shadowColor = "rgba(19, 32, 29, 0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(c, c, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = selected ? 4 : 1.5;
  ctx.strokeStyle = selected ? "#ffc53d" : "#d5dbd7";
  ctx.stroke();
  const inner = size * 0.7;
  ctx.drawImage(image, c - inner / 2, c - inner / 2, inner, inner);
  return { width: canvas.width, height: canvas.height, data: new Uint8Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer) };
}

function circlePolygon(lat: number, lon: number, radiusKm: number): GeoJSON.Feature {
  const points: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    const dLat = (radiusKm / 111) * Math.sin(angle);
    const dLon = (radiusKm / (111 * Math.cos((lat * Math.PI) / 180))) * Math.cos(angle);
    points.push([lon + dLon, lat + dLat]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [points] } };
}

export default function NearbyMap({ places, center, radiusKm, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const meRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let map: Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE_URL,
        center: [21.0122, 52.2297],
        zoom: 15,
        attributionControl: false,
        cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
      });
    } catch {
      window.setTimeout(() => setFailed(true), 0);
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-left");
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(containerRef.current);

    map.on("load", async () => {
      for (const layer of map.getStyle().layers ?? []) {
        if (/poi|aerodrome_label/i.test(layer.id)) map.setLayoutProperty(layer.id, "visibility", "none");
      }
      await Promise.all(Object.entries(CATEGORY_ICON_PATHS).map(async ([key, url]) => {
        try {
          const image = await loadImage(url);
          map.addImage(`plate-${key}`, plate(image, PLATE, false), { pixelRatio: 2 });
          map.addImage(`plate-sel-${key}`, plate(image, PLATE_SELECTED, true), { pixelRatio: 2 });
        } catch {
          // A missing icon only hides that category's markers.
        }
      }));

      map.addSource("radius", { type: "geojson", data: EMPTY });
      map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#ffc53d", "fill-opacity": 0.08 } });
      map.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": "#d39b00", "line-width": 2, "line-dasharray": [2, 2] } });

      map.addSource("places", { type: "geojson", data: EMPTY, cluster: true, clusterRadius: 42, clusterMaxZoom: 16 });
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "places",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#13201d",
          "circle-radius": ["step", ["get", "point_count"], 17, 10, 20, 40, 24, 100, 28],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 3,
        },
      });
      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "places",
        filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true },
        paint: { "text-color": "#ffffff" },
      });
      map.addLayer({
        id: "places-points",
        type: "symbol",
        source: "places",
        filter: ["!", ["has", "point_count"]],
        layout: { "icon-image": ["concat", "plate-", ["get", "icon"]], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "order"] },
      });
      map.addLayer({
        id: "places-selected",
        type: "symbol",
        source: "places",
        filter: ["==", ["get", "id"], ""],
        layout: { "icon-image": ["concat", "plate-sel-", ["get", "icon"]], "icon-allow-overlap": true, "icon-ignore-placement": true },
      });

      map.on("click", "places-points", (event: MapLayerMouseEvent) => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") onSelectRef.current(id);
      });
      map.on("click", "clusters", async (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const source = map.getSource("places") as GeoJSONSource | undefined;
        if (!feature || !source || feature.geometry.type !== "Point") return;
        try {
          const zoom = await source.getClusterExpansionZoom(feature.properties?.cluster_id);
          map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom: zoom + 0.2 });
        } catch {
          map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom: map.getZoom() + 2 });
        }
      });
      for (const layer of ["places-points", "clusters"]) {
        map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
      }
      setReady(true);
    });

    return () => {
      resize.disconnect();
      meRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Points
  useEffect(() => {
    const source = ready ? (mapRef.current?.getSource("places") as GeoJSONSource | undefined) : undefined;
    source?.setData({
      type: "FeatureCollection",
      features: places.map((place, index) => ({
        type: "Feature",
        properties: { id: place.id, icon: place.cuisine, order: index },
        geometry: { type: "Point", coordinates: [place.longitude, place.latitude] },
      })),
    });
  }, [places, ready]);

  // My position and the search circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !center) return;
    (map.getSource("radius") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [circlePolygon(center.lat, center.lon, radiusKm)] });
    if (!meRef.current) {
      const dot = document.createElement("div");
      dot.className = "me-dot";
      dot.setAttribute("aria-label", "Twoja lokalizacja");
      meRef.current = new Marker({ element: dot }).setLngLat([center.lon, center.lat]).addTo(map);
    } else {
      meRef.current.setLngLat([center.lon, center.lat]);
    }
    const ring = circlePolygon(center.lat, center.lon, radiusKm).geometry as GeoJSON.Polygon;
    const bounds = ring.coordinates[0].reduce((box, point) => box.extend(point as [number, number]), new LngLatBounds());
    map.fitBounds(bounds, { padding: 30, duration: 600 });
  }, [center, radiusKm, ready]);

  // Selection
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setFilter("places-selected", ["==", ["get", "id"], selectedId ?? ""]);
    const place = places.find((item) => item.id === selectedId);
    if (place) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const mobile = window.matchMedia("(max-width: 900px)").matches;
      map.easeTo({ center: [place.longitude, place.latitude], zoom: Math.max(map.getZoom(), 16.5), duration: reduce ? 0 : 450, offset: [0, mobile ? 0 : -110] });
    }
    // Only react to a new selection, not to filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, ready]);

  if (failed) return <div className="map-unavailable" role="status"><p>Mapa nie działa w tej przeglądarce. Lista lokali działa normalnie.</p></div>;
  return <div ref={containerRef} className="interactive-map map-plain" aria-label="Mapa lokali w pobliżu" />;
}
