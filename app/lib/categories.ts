import type { Category, CuisineId, DrinkCategoryId } from "./types";

export const DEFAULT_LOCATION = {
  label: "Centrum, Marszałkowska 126/134, Warszawa",
  coordinates: { lat: 52.2347824, lon: 21.0094665 },
};

export const RADIUS_OPTIONS = [1, 3, 5, 10] as const;

export const CUISINES: Array<Category<CuisineId>> = [
  { id: "pizza", label: "Pizza", description: "Pizzerie i lokale z pizzą" },
  { id: "american", label: "Amerykańska", description: "Burgery, BBQ, steki i wings" },
  { id: "italian", label: "Włoska", description: "Pasta i trattorie" },
  { id: "mexican", label: "Meksykańska", description: "Tacos, burrito, latynoska" },
  { id: "kebab", label: "Kebab", description: "Kebab, gyros, Bliski Wschód" },
  { id: "asian", label: "Azjatycka", description: "Wszystkie kuchnie Azji" },
  { id: "japanese", label: "Japońska", description: "Sushi, ramen, izakaya" },
  { id: "vietnamese", label: "Wietnamska / tajska", description: "Pho, pad thai, curry" },
  { id: "indian", label: "Indyjska", description: "Curry, tandoori, biryani" },
  { id: "georgian", label: "Gruzińska", description: "Chinkali i chaczapuri" },
  { id: "polish", label: "Polska", description: "Kuchnia polska i regionalna" },
  { id: "vege", label: "Wege", description: "Roślinna i wegetariańska" },
];

export const DRINK_CATEGORIES: Array<Category<DrinkCategoryId>> = [
  { id: "pubs", label: "Puby", description: "Piwiarnie, browary, multitapy" },
  { id: "cocktails", label: "Bary", description: "Bary i koktajle" },
  { id: "clubs", label: "Kluby", description: "Kluby nocne i taneczne" },
  { id: "wine", label: "Wino", description: "Winiarnie i wine bary" },
  { id: "alcohol-shops", label: "Sklepy", description: "Monopolowe i Żabki" },
];

export const OTHER_CATEGORY: Category<"other"> = { id: "other", label: "Inne", description: "Kawiarnie i lokale bez kategorii" };

export const NEARBY_RADIUS_OPTIONS = [0.5, 1, 2] as const;

export function formatRadius(value: number) {
  return value < 1 ? `${Math.round(value * 1000)} m` : `${String(value).replace(".", ",")} km`;
}

export const FOOD_LOADING_COPY: Record<CuisineId, string[]> = {
  pizza: ["Rozgrzewamy piec do pizzy…", "Rozciągamy ciasto…", "Czekamy, aż ser się zarumieni…", "Polujemy na ostatni plaster salami…", "Sprawdzamy, czy ananas się nie zakradł…", "Kroimy pizzę na matematycznie równe kawałki…"],
  american: ["Smażymy kotleta do burgera…", "Podpiekamy bułkę…", "Dokładamy frytki i sos…", "Budujemy burgera wyższego niż rozsądek…", "Pilnujemy, żeby bekon chrupał…", "Szukamy miejsca z frytkami bez dna…"],
  italian: ["Gotujemy makaron al dente…", "Mieszamy sos pomidorowy…", "Ścieramy parmezan…", "Pytamy nonnę, czy sos jest już gotowy…", "Liczymy listki bazylii…", "Udawajmy, że jedna porcja tiramisu wystarczy…"],
  mexican: ["Podgrzewamy tortille…", "Kroimy awokado na guacamole…", "Sprawdzamy, czy salsa jest naprawdę ostra…", "Zawijamy burrito ciaśniej niż plan dnia…", "Wyciskamy limonkę na wszystko…", "Szukamy taco, które nie rozpadnie się przy pierwszym gryzie…"],
  japanese: ["Formujemy nigiri…", "Gotujemy bulion do ramenu…", "Ostrzymy nóż do sashimi…", "Szukamy idealnej proporcji wasabi…", "Ćwiczymy jedzenie pałeczkami…", "Zawijamy maki z precyzją samuraja…"],
  vietnamese: ["Gotujemy bulion do pho przez całą noc…", "Rwiemy świeżą bazylię tajską…", "Smażymy pad thai w woku…", "Dodajemy kolendrę (sorry, przeciwnicy)…", "Szukamy bun bo, który rozgrzeje dzień…", "Sprawdzamy, czy curry jest „trochę ostre” czy naprawdę…"],
  kebab: ["Ścinamy mięso z rożna…", "Podgrzewamy pitę…", "Dodajemy warzywa i sos…", "Rozstrzygamy spór: łagodny czy ostry…", "Zawijamy kebaba, żeby nic nie uciekło…", "Szukamy największego kebaba w promieniu…"],
  asian: ["Rozgrzewamy wok…", "Gotujemy ryż…", "Doprawiamy odrobiną chili…", "Ćwiczymy jedzenie pałeczkami…", "Liczymy pierożki, zanim znikną…", "Szukamy ramenu, który naprawia dzień…"],
  indian: ["Prażymy aromatyczne przyprawy…", "Mieszamy curry, aż pachnie na całą ulicę…", "Wyciągamy naan prosto z pieca…", "Sprawdzamy poziom ostrości bez brawury…", "Szukamy biryani z idealnym ryżem…", "Dorzucamy jeszcze odrobinę garam masala…"],
  georgian: ["Lepimy chinkali z odpowiednią liczbą zakładek…", "Czekamy, aż chaczapuri wypłynie serem…", "Mieszamy lobio w glinianym garnku…", "Liczymy chinkali — jednego zawsze brakuje…", "Pilnujemy, żeby żółtko zostało na środku…", "Szukamy gruzińskiej uczty dla całej ekipy…"],
  polish: ["Lepimy pierogi…", "Smażymy kotleta…", "Nakładamy domowe dodatki…", "Sprawdzamy, czy rosół ma złote oczka…", "Bronimy ostatniego placka ziemniaczanego…", "Szukamy porcji jak u babci…"],
  vege: ["Siekamy świeże warzywa…", "Prażymy pestki…", "Mieszamy roślinne składniki…", "Przekonujemy tofu, żeby miało charakter…", "Szukamy hummusu bez końca…", "Sprawdzamy, czy burger naprawdę jest z roślin…"],
};

export const DRINK_LOADING_COPY: Record<DrinkCategoryId, string[]> = {
  pubs: ["Nalewamy piwo…", "Czekamy, aż opadnie piana…", "Sprawdzamy krany z kraftem…", "Szukamy kufla większego niż poniedziałek…", "Pytamy barmana, co dziś najlepiej leją…", "Liczymy chmiele, zanim się pomylimy…"],
  cocktails: ["Wstrząsamy shakerem…", "Chłodzimy kieliszek…", "Dekorujemy koktajl…", "Szukamy oliwki do martini…", "Ustalamy, czy mieszane, czy wstrząśnięte…", "Sprawdzamy, czy parasolka pasuje do drinka…"],
  clubs: ["Rozgrzewamy parkiet…", "Kręcimy kulą disco…", "Sprawdzamy, kto gra dziś za konsoletą…", "Negocjujemy z bramkarzem…", "Szukamy basu, który czuć w klatce…", "Liczymy, ile zostało do zamknięcia…"],
  wine: ["Otwieramy butelkę wina…", "Dajemy winu odetchnąć…", "Dobieramy odpowiedni kieliszek…", "Wąchamy korek z bardzo poważną miną…", "Szukamy nut porzeczki i dobrych decyzji…", "Sprawdzamy, gdzie sommelier nie ocenia…"],
  "alcohol-shops": ["Przeglądamy półki z trunkami…", "Szukamy sklepów specjalistycznych…", "Sprawdzamy także pobliskie Żabki…", "Porównujemy etykiety jak zawodowi degustatorzy…", "Szukamy półki z czymś ciekawszym niż zwykle…", "Sprawdzamy, gdzie wybór nie kończy się na dwóch butelkach…"],
};

export function findCategory<Id extends string>(list: Array<Category<Id>>, id: Id): Category<Id> {
  return list.find((item) => item.id === id) ?? list[0];
}

export function formatKm(value: number) {
  return `${value.toFixed(1).replace(".", ",")} km`;
}

export function pluralPlaces(count: number) {
  if (count === 1) return "1 miejsce";
  const lastTwo = count % 100;
  const last = count % 10;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} miejsca`;
  return `${count} miejsc`;
}
