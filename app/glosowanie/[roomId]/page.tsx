"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import SiteHeader from "../../components/SiteHeader";
import SiteFooter from "../../components/SiteFooter";
import PlatePicker from "../../components/PlatePicker";
import PlaceExplorer from "../../components/PlaceExplorer";
import CategoryIcon from "../../components/CategoryIcon";
import { CUISINES, FOOD_LOADING_COPY, findCategory } from "../../lib/categories";
import { usePlaceSearch } from "../../lib/usePlaceSearch";
import type { CuisineId, Restaurant } from "../../lib/types";

type Room = { id: string; location: string; coordinates: { lat: number; lon: number } | null; radiusKm: number; createdAt: number; expiresAt: number };
type RankingItem = { cuisine: CuisineId; score: number; firstVotes: number; secondVotes: number };
type RoomPayload = { room: Room; votesCount: number; participantNames: string[]; ranking: RankingItem[]; leaders: CuisineId[]; ownVote: { participantName: string; firstChoice: CuisineId; secondChoice: CuisineId | null } | null };

function createParticipantId() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function votersLabel(count: number) {
  if (count === 0) return "Czekamy na pierwszy głos";
  if (count === 1) return "1 osoba zagłosowała";
  const last = count % 10;
  const lastTwo = count % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? `${count} osoby zagłosowały` : `${count} osób zagłosowało`;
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
  const formHydrated = useRef(false);
  const places = usePlaceSearch<Restaurant>("/api/restaurants");
  const searchPlaces = places.search;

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
      const payload = (await response.json()) as RoomPayload & { error?: string };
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
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") loadRoom(true); }, 2500);
    return () => { window.clearTimeout(kickoff); window.clearInterval(timer); };
  }, [participantId, loadRoom]);

  const leaderSignature = data?.leaders.slice().sort().join(",") ?? "";
  const roomLocation = data?.room.location ?? "";
  const roomRadiusKm = data?.room.radiusKm ?? 0;
  const roomLatitude = data?.room.coordinates?.lat;
  const roomLongitude = data?.room.coordinates?.lon;
  useEffect(() => {
    if (!leaderSignature || !roomLocation || !roomRadiusKm) return;
    const kickoff = window.setTimeout(() => {
      void searchPlaces({
        location: roomLocation,
        coordinates: roomLatitude !== undefined && roomLongitude !== undefined ? { lat: roomLatitude, lon: roomLongitude } : null,
        radiusKm: roomRadiusKm,
        cuisines: leaderSignature.split(","),
      });
    }, 0);
    return () => window.clearTimeout(kickoff);
  }, [leaderSignature, roomLatitude, roomLocation, roomLongitude, roomRadiusKm, searchPlaces]);

  function chooseCuisine(id: CuisineId) {
    setSavedMessage("");
    if (firstChoice === id) {
      setFirstChoice(secondChoice);
      setSecondChoice(null);
    } else if (secondChoice === id) {
      setSecondChoice(null);
    } else if (!firstChoice) {
      setFirstChoice(id);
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
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Nie udało się zapisać głosu.");
      formHydrated.current = true;
      setSavedMessage(data?.ownVote ? "Głos zaktualizowany." : "Głos zapisany.");
      await loadRoom(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Nie udało się zapisać głosu."); }
    finally { setSaving(false); }
  }

  const shareUrl = typeof window === "undefined" ? `/glosowanie/${roomId}` : `${window.location.origin}/glosowanie/${roomId}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch { setError("Nie udało się skopiować linku. Skopiuj adres z paska przeglądarki."); }
  }

  const maxScore = useMemo(() => Math.max(1, ...(data?.ranking.map((item) => item.score) ?? [1])), [data?.ranking]);
  const expiresLabel = data?.room ? new Intl.DateTimeFormat("pl-PL", { weekday: "long", hour: "2-digit", minute: "2-digit" }).format(data.room.expiresAt) : "";
  const isNewRoom = searchParams.get("nowe") === "1";
  const badges: Partial<Record<CuisineId, string>> = {};
  if (firstChoice) badges[firstChoice] = "1";
  if (secondChoice) badges[secondChoice] = "2";

  if (loading) return (
    <main className="page">
      <SiteHeader active="vote" />
      <div className="room-loading" role="status"><span className="mini-spinner" aria-hidden="true" /> Dołączam do głosowania…</div>
    </main>
  );

  if (!data) return (
    <main className="page">
      <SiteHeader active="vote" />
      <section className="expired" aria-labelledby="expired-title">
        <p className="eyebrow">Pokój zamknięty</p>
        <h1 id="expired-title" className="display">To głosowanie <em>wygasło.</em></h1>
        <p className="lede">{error || "Pokój nie istnieje albo jego dane zostały już usunięte."}</p>
        <Link className="primary-button" href="/glosowanie">Utwórz nowe głosowanie</Link>
      </section>
    </main>
  );

  const leaderLabels = data.leaders.map((id) => findCategory(CUISINES, id).label);

  return (
    <main className="page">
      <SiteHeader active="vote" />

      <section className="room-hero" aria-labelledby="room-title">
        <div>
          <p className="eyebrow"><span className="live-dot" aria-hidden="true" /> Głosowanie na żywo</p>
          <h1 id="room-title" className="display">Na co dziś <em>idziemy?</em></h1>
          <p className="lede room-where">{data.room.location} · do {data.room.radiusKm} km</p>
        </div>
        <div className={`share-card${isNewRoom ? " is-new" : ""}`}>
          {isNewRoom && <strong>Pokój gotowy. Wyślij link ekipie.</strong>}
          <div className="share-row">
            <code>{shareUrl.replace(/^https?:\/\//, "")}</code>
            <button type="button" className="primary-button" onClick={copyLink}>{copied ? "Skopiowano ✓" : "Kopiuj link"}</button>
          </div>
        </div>
      </section>

      <section className="vote-grid">
        <div className="panel vote-panel">
          <div className="panel-head">
            <h2>Twój głos</h2>
            <span className="points-legend"><b>1.</b> wybór 2 pkt · <b>2.</b> wybór 1 pkt</span>
          </div>
          <label className="name-field">
            <span>Imię lub pseudonim</span>
            <input value={name} maxLength={40} placeholder="np. Kasia z IT" autoComplete="nickname" onChange={(event) => { setName(event.target.value); setSavedMessage(""); }} />
          </label>
          <PlatePicker label="Wybierz do dwóch kuchni" items={CUISINES} selected={[firstChoice, secondChoice].filter((id): id is CuisineId => Boolean(id))} badges={badges} onPick={chooseCuisine} compact />
          {error && <p className="alert alert-inline" role="alert">{error}</p>}
          <div className="vote-actions">
            <button className="primary-button" type="button" disabled={saving || !firstChoice || !name.trim()} onClick={saveVote}>
              {saving ? "Zapisuję…" : data.ownVote ? "Zaktualizuj głos" : "Oddaj głos"}
            </button>
            {savedMessage ? <span className="saved" role="status">✓ {savedMessage}</span> : <span className="fine-print">Głos możesz zmienić później na tym urządzeniu.</span>}
          </div>
        </div>

        <aside className="panel ranking" aria-live="polite" aria-labelledby="ranking-title">
          <div className="panel-head">
            <h2 id="ranking-title">{votersLabel(data.votesCount)}</h2>
            <span className="pill-muted"><span className="live-dot" aria-hidden="true" /> na żywo</span>
          </div>
          <ol className="ranking-list">
            {data.ranking.map((item) => {
              const isLeader = data.leaders.includes(item.cuisine);
              return (
                <li key={item.cuisine} className={isLeader ? "is-leader" : undefined}>
                  <CategoryIcon name={item.cuisine} className="ranking-icon" />
                  <div className="ranking-body">
                    <span className="ranking-name">{findCategory(CUISINES, item.cuisine).label}{isLeader && <em>prowadzi</em>}</span>
                    <span className="ranking-bar"><i style={{ width: `${item.score ? Math.max(6, (item.score / maxScore) * 100) : 0}%` }} /></span>
                  </div>
                  <span className="ranking-score">{item.score}<small> pkt</small></span>
                </li>
              );
            })}
          </ol>
          {data.participantNames.length > 0 && (
            <div className="voters">
              {data.participantNames.map((participant, index) => <span key={`${participant}-${index}`} title={participant}>{participant}</span>)}
            </div>
          )}
          <p className="fine-print">Pokój wygaśnie: {expiresLabel}.</p>
        </aside>
      </section>

      {data.leaders.length > 0 && (
        <>
          <div className="leaders-head">
            <p className="eyebrow">{data.leaders.length > 1 ? "Remis na prowadzeniu" : "Aktualnie wygrywa"}</p>
            <h2 className="display display-sm">{leaderLabels.join(" + ")}</h2>
            <p className="lede">Lista lokali zmienia się razem z wynikiem.</p>
          </div>
          <PlaceExplorer
            results={places.results}
            status={places.status}
            heading="Lokale w okolicy"
            radius={data.room.radiusKm}
            loadingIcon={data.leaders[0]}
            loadingCopy={FOOD_LOADING_COPY[data.leaders[0]]}
            idleTitle="Czekamy na głosy"
            idleText="Lokale pojawią się, gdy ktoś zagłosuje."
            emptyText="Brak lokali w tej kategorii. W nowym pokoju możesz ustawić większy promień."
          />
        </>
      )}

      <SiteFooter note="Dane pokoju są automatycznie usuwane po 48 godzinach." />
    </main>
  );
}
