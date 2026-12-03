"use client";

import { useState } from "react";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import LocationBar from "../components/LocationBar";
import PlateStack from "../components/PlateStack";
import { DEFAULT_LOCATION } from "../lib/categories";
import type { Coordinates } from "../lib/types";

const STEPS = [
  { title: "Utwórz pokój", text: "Podaj adres biura i promień." },
  { title: "Wyślij link", text: "Wklej go na Teams. Bez kodów i logowania." },
  { title: "Głosujcie", text: "Każdy wybiera do dwóch kuchni. Ranking zmienia się na żywo." },
];

export default function CreateVotingRoomPage() {
  const [location, setLocation] = useState(DEFAULT_LOCATION.label);
  const [coordinates, setCoordinates] = useState<Coordinates | null>(DEFAULT_LOCATION.coordinates);
  const [radius, setRadius] = useState(3);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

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
      const payload = (await response.json()) as { roomId?: string; error?: string };
      if (!response.ok || !payload.roomId) throw new Error(payload.error ?? "create_failed");
      window.location.assign(`/glosowanie/${payload.roomId}?nowe=1`);
    } catch (cause) {
      setError(cause instanceof Error && cause.message !== "create_failed" ? cause.message : "Nie udało się utworzyć głosowania. Spróbuj ponownie.");
      setCreating(false);
    }
  }

  return (
    <main className="page" aria-busy={creating}>
      <SiteHeader active="vote" />

      <section className="hero hero-split" aria-labelledby="vote-title">
        <div>
          <p className="eyebrow">Wspólny wybór na żywo</p>
          <h1 id="vote-title" className="display">Niech zdecyduje <em>ekipa.</em></h1>
          <p className="lede">Jeden link na Teams, dwa głosy na osobę i koniec dyskusji o lunchu.</p>
        </div>
        <PlateStack items={["pizza", "asian", "polish"]} />
      </section>

      <section className="panel create-room" aria-labelledby="create-room-title">
        <h2 id="create-room-title">Gdzie dziś szukamy?</h2>
        <LocationBar
          label={location}
          coordinates={coordinates}
          onChange={(label, coords) => { setLocation(label); setCoordinates(coords); }}
          radius={radius}
          onRadiusChange={setRadius}
          onSubmit={createRoom}
          submitLabel="Utwórz głosowanie"
          busy={creating}
          allowGeolocation={false}
        />
        {error && <p className="alert alert-inline" role="alert">{error}</p>}
        <ol className="steps">
          {STEPS.map((step, index) => (
            <li key={step.title}><span className="step-num">{index + 1}</span><div><strong>{step.title}</strong><p>{step.text}</p></div></li>
          ))}
        </ol>
        <p className="fine-print">Pokój i głosy są automatycznie usuwane po 48 godzinach.</p>
      </section>

      <SiteFooter />
    </main>
  );
}
