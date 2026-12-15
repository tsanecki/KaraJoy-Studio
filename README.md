# KaraJoy Studio 0.1.0

Pierwszy prototyp desktopowego edytora piosenek `.kj` dla KaraJoy. Działa lokalnie, bez konta i usług sieciowych. Electron + JavaScript + HTML Canvas; bez frameworka UI.

## Uruchomienie (Windows, Linux, macOS)

Wymagany Node.js 22+ i npm. Instalacja zależności wymaga internetu. W katalogu projektu:

```sh
npm install
npm start
```

Wersja Electron jest zgodna z wersją zadeklarowaną w repozytorium odtwarzacza podczas przygotowania prototypu. Budowanie instalatorów (najlepiej na docelowym systemie):

```sh
npm run build:win
npm run build:linux
npm run build:mac
```

Wyniki w `dist/`. Nie dołączono `node_modules`, gotowych instalatorów ani pliku blokady npm (instalacja nie była dostępna w środowisku przygotowania).

## Szybki start

1. Otwórz `examples/demo.kj` (syntetyczny sygnał audio i przykładowy tekst) lub własny KJ. Możesz również wybrać Nowy i dodać audio.
2. Zmień tytuł, wykonawcę i ustawienia sceny. Wybierz warstwę `lyrics`.
3. Wklej tekst: wiersze to linie, separator `|` pozwala ręcznie podzielić na sylaby. Bez separatora program dzieli na słowa, zachowując spacje. Wstępne czasy nie są automatycznym dopasowaniem do nagrania.
4. Zaznacz pierwszy segment do synchronizacji, wybierz Zacznij synchronizację, uruchom audio i naciskaj spację na początku kolejnych segmentów. Każdy nowy znacznik zamyka poprzedni segment. Przycisk Zakończ segment pozwala zostawić przerwę. Zakończenie trybu zamyka aktywny segment w bieżącym czasie. Przed synchronizacją ustaw odpowiedni punkt odtwarzania.
5. Skoryguj czasy w tabeli (milisekundy). Oś czasu pokazuje przebieg audio i segmenty wybranej warstwy; kliknięcie przewija do wybranego momentu.
6. Dodaj obrazy, wideo, tła lub napisy. Ustaw kolejność i właściwości warstw. Pozycje są w pikselach logicznych sceny. Lista jest wyświetlana od warstwy przedniej do tylnej (model KJ ma odwrotną kolejność).
7. Zapisz jako nowy `.kj`, następnie otwórz go w odtwarzaczu KaraJoy. Zalecane jest używanie kopii oryginału podczas testów.

Skróty: Ctrl/Cmd+S zapis, Ctrl/Cmd+Shift+S zapis jako, Ctrl/Cmd+O otwórz, Ctrl/Cmd+Z cofnij, Ctrl/Cmd+Shift+Z ponów (poza edycją pól tekstowych). Spacja: odtwarzanie/pauza, w trybie synchronizacji znacznik; przycisk Odtwórz nadal steruje transportem.

## Obsługiwany zakres

- Otwieranie i zapisywanie archiwów KJ 1.x z rozpoznanymi wymaganymi funkcjami; tworzenie plików KJ 1.0 i podnoszenie wersji przy użyciu nowych funkcji. Zachowane są nieedytowane pola JSON, binarne zasoby i dodatkowe wpisy archiwum, w tym `source/`. Nie gwarantuje identyczności bajtowej pliku ZIP.
- Podstawowa walidacja struktury, referencji, SHA-256, CRC, przedziałów czasowych i klatek kluczowych, limit 256 MiB. Zapis przez plik tymczasowy i zmianę nazwy.
- Import MP3/WAV/OGG/FLAC i innych obsługiwanych formatów audio, PNG/JPEG/WebP/GIF/BMP, MP4/WebM. Odtwarzanie zależy od kodeków Electron; brak transkodowania FFmpeg. Wybór pojedynczej ścieżki odsłuchu (bez miksowania).
- Podgląd podczas odtwarzania i pauzy, waveform, zoom osi, tekst, podstawowe efekty stylu i transformacje z klatkami kluczowymi, paginacja, podstawowe obrazy i wideo.
- Właściwości sceny i warstw, edycja segmentów, podstawowe undo/redo (100 operacji). Importowane zasoby po cofnięciu operacji są przechowywane w pamięci na potrzeby ponawiania do czasu zamknięcia projektu.

## Ograniczenia prototypu

To nie jest pełna implementacja KJ 1.5. Podgląd nie odtwarza CD+G, MilkDrop, animacji sprite, przejść i tint mediaEffects oraz zaawansowanych krzywych i zdarzeń tekstowych. Złożone warstwy pozostają zapisane; ich animacje mogą nadpisywać edytowane wartości bazowe. Zaawansowane pola nie są w pełni walidowane. Brak importu KFN, automatycznej synchronizacji, automatycznej sylabizacji, edycji klatek kluczowych, przeciągania granic segmentów, instalatorów i pełnych testów międzyplatformowych. Podgląd jest osobną uproszczoną implementacją, a nie współdzielonym rendererem odtwarzacza. Docelowo warto wydzielić wspólny silnik.

## Struktura

- `src/main.cjs` / `preload.cjs` — proces Electron, okna plików, IPC i zapis.
- `src/zip.cjs` — obsługa kontenera ZIP (na podstawie KaraJoy `src/zip.cjs`).
- `src/kj.cjs` — model, podstawowa walidacja i serializacja.
- `src/preview.js` — uproszczony renderer oparty na regułach KJ.
- `src/editor.js` / `index.html` / `style.css` — interfejs, model edycji i transport.
- `examples/` — przykładowy KJ i generator; `test/` — testy Node.

## Testy

```sh
npm test
npm run check
node examples/generate.cjs
```

W środowisku przygotowania: 6/6 testów Node, kontrola składni JS oraz test interfejsu w Chromium z atrapą IPC (otwarcie demonstracji, edycja tekstu/metadanych, undo/redo, wklejanie, synchronizacja, przekazanie modelu do zapisu) przeszły. Nie uruchomiono natywnej aplikacji Electron ani odtwarzacza KaraJoy — brak dostępu do pobrania zależności. Nie zweryfikowano wszystkich oryginalnych przykładowych archiwów. Test UI nie obejmuje natywnych dialogów, zapisu na dysk przez Electron ani CSP (uruchomiono skrypty w pustej stronie testowej).

## Źródło i dalszy rozwój

Format i reguły renderowania: https://github.com/tsanecki/KaraJoy/blob/main/docs/KJ-1.0.md

Odtwarzacz: https://github.com/tsanecki/KaraJoy (gałąź main). Ten prototyp jest osobnym projektem, nie modyfikuje repozytorium odtwarzacza. Kolejny krok: wspólny renderer i pełny walidator, test zgodności ze wszystkimi przykładami oraz natywny test Electron.
