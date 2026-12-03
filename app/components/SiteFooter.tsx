export default function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="site-footer" aria-label="Źródła mapy i danych">
      <p>
        Mapa: <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>, <a href="https://maplibre.org/" target="_blank" rel="noreferrer">MapLibre</a>, kafelki <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>, dane © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.
      </p>
      <p>
        Lokale: <a href="https://www.openstreetmap.org/" target="_blank" rel="noreferrer">OpenStreetMap</a>, <a href="https://nominatim.org/" target="_blank" rel="noreferrer">Nominatim</a> i <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">Wikidata</a> oraz <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps Foundation</a> (CDLA Permissive 2.0, w tym dane Foursquare OS Places na licencji Apache 2.0). Strony, telefony i godziny otwarcia pokazujemy tylko wtedy, gdy są w źródle.{note ? ` ${note}` : ""}
      </p>
      <p className="site-footer-lab"><a href="https://reviselab.pl">reviselab.pl</a></p>
    </footer>
  );
}
