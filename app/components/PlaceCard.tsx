import CategoryIcon from "./CategoryIcon";
import Icon, { type IconName } from "./Icon";
import { formatKm } from "../lib/categories";
import { todayHours, weekSummary, type OpenState } from "../lib/openingHours";
import type { Place } from "../lib/types";

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function Fact({ icon, label, children, missing }: { icon: IconName; label: string; children?: React.ReactNode; missing?: boolean }) {
  return (
    <div className={`fact${missing ? " is-missing" : ""}`}>
      <dt><Icon name={icon} size={16} /> {label}</dt>
      <dd>{missing ? "brak danych" : children}</dd>
    </div>
  );
}

/** Details of the selected place, shown over the map (desktop) or under it (mobile). */
export default function PlaceCard({ place, state, now, directionsUrl }: { place: Place; state: OpenState; now: Date | null; directionsUrl: string }) {
  const today = now ? todayHours(place.openingHours, now) : null;
  const week = weekSummary(place.openingHours);
  const telHref = place.phone ? `tel:${place.phone.replace(/[^\d+]/g, "")}` : undefined;

  return (
    <article className="place-card-detail" aria-label={`Szczegóły: ${place.name}`}>
      <header className="pcd-head">
        <CategoryIcon name={place.cuisine} className="pcd-plate" />
        <div className="pcd-title">
          <small>{place.cuisineLabel}</small>
          <h3>{place.name}</h3>
        </div>
        <span className={`pcd-status${state ? (state.open ? " is-open" : " is-closed") : ""}`}>
          {state ? (state.open ? "Otwarte" : "Zamknięte") : "Godziny nieznane"}
          {state && (state.open ? <small>{state.label.replace(/^otwarte /, "")}</small> : state.label.startsWith("otwarcie") && <small>{state.label}</small>)}
        </span>
      </header>

      <dl className="pcd-facts">
        <Fact icon="clock" label="Dziś" missing={!place.openingHours}>
          {today ?? place.openingHours}
          {week && <span className="fact-sub">{week}</span>}
          {!week && place.openingHours && <span className="fact-sub">zapis z mapy: {place.openingHours}</span>}
        </Fact>
        <Fact icon="pin" label="Adres" missing={!place.address}>
          {place.address} <span className="fact-sub">{formatKm(place.distanceKm)} od wybranego miejsca</span>
        </Fact>
        <Fact icon="phone" label="Telefon" missing={!place.phone}>
          <a href={telHref}>{place.phone}</a>
        </Fact>
        <Fact icon="globe" label="Strona" missing={!place.website}>
          {place.website && <a href={place.website} target="_blank" rel="noreferrer">{domainOf(place.website)} ↗</a>}
        </Fact>
      </dl>

      <div className="pcd-actions">
        <a className="primary-button" href={directionsUrl} target="_blank" rel="noreferrer"><Icon name="route" /> Prowadź</a>
        {place.website && <a className="ghost-button" href={place.website} target="_blank" rel="noreferrer"><Icon name="globe" /> Strona</a>}
        {telHref && <a className="ghost-button" href={telHref}><Icon name="phone" /> Zadzwoń</a>}
      </div>
    </article>
  );
}
