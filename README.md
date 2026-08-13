# Co dziś jemy?

Aplikacja do wyszukiwania lokali gastronomicznych oraz grupowego głosowania na kuchnię. Projekt jest przygotowany do wdrożenia jako Cloudflare Worker połączony z repozytorium GitHub.

## Funkcje

- wyszukiwanie restauracji według kategorii i promienia,
- interaktywna mapa lokali,
- adres z podpowiedziami,
- informacje o stronie, telefonie i godzinach otwarcia, jeśli źródło je udostępnia,
- głosowanie grupowe dostępne przez sam link,
- dwa wybory: pierwszy za 2 punkty, drugi za 1 punkt,
- ranking aktualizowany na żywo,
- wyświetlanie lokali ze wszystkich zwycięskich kategorii przy remisie,
- automatyczne wygaszanie głosowań po 48 godzinach.
- osobna zakładka „na drinka? - nayebka” z pubami, cocktail barami, winem i sklepami alkoholowymi.

## Wymagania

- Node.js 22.13 lub nowszy,
- konto Cloudflare,
- repozytorium GitHub,
- baza Cloudflare D1 do przechowywania pokoi i głosów.

## Uruchomienie lokalne

```bash
npm ci
npm run dev
```

## Konfiguracja Cloudflare D1

Paczka jest przygotowana dla istniejącej bazy `co-dzis-jemy-db` i zawiera jej obecny identyfikator w `wrangler.jsonc`. Nie zmieniaj tego identyfikatora, dopóki aplikacja korzysta z tej samej bazy na tym samym koncie Cloudflare.

Nazwa powiązania musi pozostać dokładnie `DB`, ponieważ pod taką nazwą aplikacja odwołuje się do bazy. Tabele i indeksy zostaną utworzone automatycznie przy pierwszym użyciu głosowania — nie trzeba ręcznie importować pliku SQL.

## Połączenie z istniejącym Workerem

W pliku `wrangler.jsonc` pole `name` ma wartość `co-dzis-jemy`. Musi ono być identyczne z nazwą Workera widoczną w panelu Cloudflare. Jeśli Twój Worker ma inną nazwę, zmień wartość `name` przed wdrożeniem.

W Cloudflare wejdź w Worker → **Settings → Builds** i ustaw:

- Production branch: `main`
- Build command: `npm run build`
- Deploy command: `npm run deploy:cloudflare`
- Non-production branch deploy command: `npm run deploy:preview`
- Root directory: `/`

Po zapisaniu konfiguracji każde wysłanie zmian do gałęzi `main` automatycznie zbuduje i wdroży aplikację.

Istniejąca domena `cojemy.reviselab.pl` jest przypisana do Workera `co-dzis-jemy`, dlatego po poprawnym wdrożeniu nie trzeba jej dodawać ponownie.

## Przydatne polecenia

```bash
npm run lint
npm test
npm run build
npm run deploy
```

`npm run deploy` buduje i wdraża projekt lokalnie. Wymaga wcześniejszego zalogowania poleceniem `npx wrangler login`.

## Źródła danych

Aplikacja korzysta z OpenStreetMap, Overpass API, Nominatim, Wikidata oraz OpenFreeMap/MapLibre. Dostępność informacji o telefonach, stronach internetowych i godzinach zależy od kompletności danych źródłowych.
