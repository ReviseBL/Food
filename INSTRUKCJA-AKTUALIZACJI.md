# Aktualizacja przez GitHub Desktop i Cloudflare

## 1. Podmiana plików

1. Rozpakuj paczkę ZIP.
2. W GitHub Desktop wybierz repozytorium `ReviseBL/Food` i gałąź `main`.
3. Kliknij **Fetch origin**, a jeżeli pojawi się **Pull origin**, kliknij również ten przycisk.
4. Wybierz **Repository → Show in Finder**.
5. Skopiuj zawartość rozpakowanego folderu `Co-dzis-jemy-v28` do katalogu repozytorium `Food` i zaakceptuj zastąpienie plików.
6. Nie usuwaj katalogu repozytorium ani ukrytego folderu `.git`.

## 2. Wysłanie do GitHuba

1. Wróć do GitHub Desktop i przejrzyj listę zmian.
2. W polu **Summary** wpisz np. `Aktualizacja aplikacji – wersja v28`.
3. Kliknij **Commit to main**.
4. Kliknij **Push origin**.

## 3. Automatyczne wdrożenie w Cloudflare

Po `Push origin` Cloudflare powinien rozpocząć wdrożenie automatycznie. W projekcie `co-dzis-jemy` ustawienia powinny pozostać następujące:

- Production branch: `main`
- Build command: `npm run build`
- Deploy command: `npm run deploy:cloudflare`
- Non-production branch deploy command: `npm run deploy:preview`
- Root directory: `/`

Postęp sprawdzisz w **Workers & Pages → co-dzis-jemy → Deployments**. Po pojawieniu się statusu **Success** odśwież `https://cojemy.reviselab.pl/` — najlepiej raz z pominięciem pamięci podręcznej (`Cmd + Shift + R`).

Nie trzeba ponownie dodawać domeny ani bindować D1, jeśli w zakładce **Bindings** nadal widnieje baza pod nazwą `DB`.
