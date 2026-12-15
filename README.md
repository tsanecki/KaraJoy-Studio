# KaraJoy Studio 0.3.1 — Effect Designer (preview)

Desktopowy edytor piosenek `.kj` dla KaraJoy. Działa lokalnie, bez konta i usług sieciowych. Electron + JavaScript + HTML Canvas; bez frameworka UI. Jest to wersja rozwojowa, nie stabilne wydanie produkcyjne.

## Uruchomienie (Windows, Linux, macOS)

Wymagany Node.js 22+ i npm. Instalacja zależności wymaga internetu. W katalogu projektu:

```sh
npm install
npm start
```

Kod renderera, walidatora oraz importera KFN z przypiętej rewizji KaraJoy jest już dołączony w `src/upstream/`. Nie trzeba pobierać go ponownie. Do konwersji niektórych filmów osadzonych w KFN potrzebny jest lokalny FFmpeg z libvpx, dostępny w PATH albo wskazany przez `KARAJOY_FFMPEG` (oraz opcjonalnie FFprobe, `KARAJOY_FFPROBE`). Import może być stratny wizualnie, tak jak w oryginalnym KaraJoy.

Budowanie instalatorów (najlepiej na docelowym systemie):

```sh
npm run build:win
npm run build:linux
npm run build:mac
```

Wyniki w `dist/`. Nie dołączono `node_modules`, gotowych instalatorów ani pliku blokady npm. Native Electron i budowanie instalatorów nie zostały uruchomione w środowisku przygotowania.

## Szybki start

1. Otwórz `examples/demo.kj` (syntetyczny sygnał audio i przykładowy tekst) lub własny KJ. Możesz również wybrać Nowy i dodać audio.
2. Zmień tytuł, wykonawcę i ustawienia sceny. Wybierz lub dodaj warstwę `lyrics`.
3. Wklej tekst: wiersze to linie, separator `|` pozwala ręcznie podzielić na sylaby. Bez separatora program stosuje heurystykę sylabizacji polskiej (PL), angielskiej (EN) lub podział na słowa, zachowując znaki i spacje. Czasy są wstępne, a nie automatycznie dopasowane do nagrania.
4. Zaznacz pierwszy segment, wybierz Zacznij synchronizację, uruchom audio i naciskaj spację na początku kolejnych segmentów. Każdy nowy znacznik zamyka poprzedni segment. Zakończ segment (Enter) pozwala zostawić przerwę. Backspace cofa znacznik. Korekta ms odejmuje ustalone opóźnienie reakcji od aktualnego czasu.
5. Na osi czasu przeciągaj segmenty, chwytaj ich krawędzie, zaznaczaj z Ctrl/Cmd, ustawiaj siatkę czasu. Ctrl/Cmd + kółko zmienia zoom; Shift + klik ustawia zakres pętli. Czasy można również zmienić w tabeli. Przyciski Podziel, Połącz i Przesuń ms służą do korekt segmentów i całej warstwy.
6. Dodaj obrazy, wideo, tła i napisy. Ustaw kolejność i właściwości warstw. Przeciągaj wybraną warstwę na scenie podczas pauzy. Pozycje są w pikselach logicznych sceny. Warstwy o animowanej pozycji edytuj za pomocą klatek kluczowych w panelu Efekty.
7. W mikserze włącz ścieżki audio i ustaw ich poziomy odsłuchu. Wybór ścieżki w transporcie ustala zegar odtwarzania; poziomy i wyciszenie nie są eksportowanym miksem. Wybierz gotowy styl tekstu lub zapisz własny w lokalnej bibliotece.
8. Użyj Sprawdź KJ, zapisz jako `.kj`, następnie otwórz plik w odtwarzaczu KaraJoy. Zalecane jest używanie kopii oryginału podczas testów.

## Nowości w 0.3 — Effect Designer

Wybierz warstwę, kliknij **Efekty** w górnym pasku. Panel zastępuje edytor tekstu; przycisk **Tekst ↩** wraca do synchronizacji. Odtwarzanie i przewijanie nadal działają. Nowe efekty zapisują się w istniejącym formacie KJ (nie zmieniono specyfikacji).

| Zakładka | Funkcje |
|---|---|
| Klatki kluczowe | Warstwa lub zaznaczony segment, X/Y, skala X/Y, obrót, krycie. Dodawanie, aktualizacja, usuwanie, zmiana czasu i wartości przez przeciąganie punktu. Interpolacje linear, step, ease-in, ease-out, ease-in-out. Czas kursora wstawia bieżący czas i wartość. |
| Efekty tekstu | Wipe/block, ramka, głębia i proporcje. Trajektoria wiersza lub efekt aktywnej sylaby. Presety neutral/bounce/slide/spin/zoom, edycja punktów X/Y/Z/obrót, fazy, kotwicy, czasu i trybu powtórzeń. Zdarzenia kolorów, podświetlenia i przesunięć. |
| Sprite | Utworzenie sprite z zaimportowanego obrazu, przedział aktywności, zanikanie, klucz koloru, pętla ruchu i krzywe wejścia/ruchu/wyjścia. Presety pop/slide/spin/float/neutral. |
| Przejścia | Dla obrazu, wideo i tła. Tint, tryb mieszania, przesunięcia, kolor tła, zmiana obrazu: cut/crossfade/left/right/up/down. Dodawanie, edycja, usuwanie zdarzeń i przejście do ich czasu. |

Punkty klatek kluczowych używają czasu bezwzględnego w ms, punkty trajektorii i sprite'ów fazy 0–1. Edytuj jedną składową krzywej naraz. Pierwsza i ostatnia faza są stałe. Interpolacja klatek i zdarzeń jest zgodna z natywnymi funkcjami KaraJoy; krzywe próbkowane mają odcinki liniowe. Wyjście sprite'a jest odtwarzane w odwrotnej fazie. Trajektoria wiersza jest rozciągnięta na czas widoczności tekstu; parametr duration/repeat jest istotny przede wszystkim dla efektu aktywnej sylaby (semantyka odtwarzacza).

Edycja integruje się z Undo/Redo, automatycznym zapisem i walidatorem. Wersja KJ i deklaracje requiredFeatures są podnoszone w razie potrzeby (1.2 tekst, 1.3 sprite, 1.4 przejścia); istniejące KJ 1.5 nadal działają. Zaawansowane efekty są zachowywane, lecz nie wszystkie mają własne kontrolki, np. MilkDrop i zdarzenia zmiany całych krzywych tekstowych. Zmienianie parametrów bazowych może nie dać widocznego efektu, jeśli nadpisuje je animacja.

**Demonstracja:** otwórz `examples/effect-demo.kj`, odtwórz 10-sekundową piosenkę, wybierz warstwy `lyrics`, `spark`, `backdrop` i `panel`. Projekt zawiera generowane lokalnie obrazy i audio; można go odtworzyć poleceniem `node examples/generate-effects.cjs`.

## Funkcje odziedziczone z 0.2

- Kod rysujący scenę wyodrębniony z renderera KaraJoy, z jego modułami animacji, paginacji, sprite, mediaEffects, CD+G i eksperymentalnego MilkDrop. Adapter Studio zapewnia podgląd także na pauzie. Brak podmiany silnika w oryginalnym odtwarzaczu.
- Wielościeżkowa oś czasu z przebiegami audio, zoomem, siatką, zaznaczeniem i przesuwaniem/skalowaniem segmentów, pętlą odsłuchu.
- Heurystyczna sylabizacja PL/EN, synchronizacja spacją, korekta opóźnienia, cofanie znaczników, ręczny podział/łączenie i globalne przesuwanie czasów.
- Przesuwanie zaznaczonej warstwy bezpośrednio na scenie; skala i obrót w inspektorze.
- Mikser odsłuchu ścieżek z Web Audio API, głośność i włączanie/wyciszanie ścieżek.
- Import KFN (KFNB/ZIP, z ograniczeniami konwertera KaraJoy), LRC i SRT (czasy sylab interpolowane w obrębie wiersza). LRC/SRT w UTF-8.
- Wbudowane i własne presety stylów warstw tekstowych. Nie są to kompletne szablony projektów.
- Automatyczna kopia robocza co 15 sekund, jeśli projekt zmieniono i nie trwa synchronizacja, przeciąganie ani inna operacja. Odzyskiwanie przy starcie i przyciskiem Odzyskaj; jeden lokalny slot odzyskiwania. Oryginalny plik nie jest nadpisywany przez autosave.
- Walidacja lokalna i walidacja oryginalnym kodekiem KaraJoy przed zapisem. Zachowanie nieedytowanych danych, zasobów i wpisów `source/`, z wyjątkiem celowych zmian użytkownika; nie gwarantuje identyczności bajtowej ZIP.

## Skróty klawiaturowe

| Skrót | Operacja |
|---|---|
| Ctrl/Cmd+N / O | Nowy / Otwórz |
| Ctrl/Cmd+S / Shift+S | Zapisz / Zapisz jako |
| Ctrl/Cmd+Z / Shift+Z lub Y | Cofnij / Ponów |
| Spacja | Odtwarzanie/pauza lub następny znacznik |
| Backspace / Enter (synchronizacja) | Cofnij znacznik / zakończ segment |
| Escape | Zakończ synchronizację lub usuń zaznaczenie wielokrotne |
| Strzałka w lewo/prawo | Przewiń o 100 ms (Shift: 1000 ms) |
| Home / End | Początek / koniec |
| + / - | Zoom |
| Delete | Usuń zaznaczony segment |

## Kod współdzielony z KaraJoy

Rewizja: `0969032403060ab084ff99aad262e694a816ae4f` (https://github.com/tsanecki/KaraJoy). Moduły upstream mają sumy Git blob zapisane w `scripts/player-sha.json`. `src/upstream/render-functions.txt` to wydzielone funkcje rysujące, `scripts/renderer-adapter.txt` to adapter Studio. `src/upstream/browser.js` jest generowany z tych plików. Jest to przypięta kopia kodu, nie wspólny pakiet monorepozytorium.

```sh
npm run build:renderer
npm run sync:player
# Alternatywnie, z lokalnej kopii KaraJoy w tej samej rewizji:
node scripts/sync-player.cjs /sciezka/do/KaraJoy
```

## Testy

```sh
npm test
npm run check
node examples/generate.cjs
```

W środowisku przygotowania: 25 testów Node przeszło, 1 pominięty (brak oryginalnych plików demonstracyjnych). Testy obejmują m.in. dwukierunkową zgodność archiwum z oryginalnym kodekiem, zachowanie danych KJ 1.5, syntetyczny KFN ZIP, sumy źródeł upstream, odzyskiwanie, LRC/SRT, sylabizację i operacje czasowe. Kontrola składni wszystkich plików JS/CJS przeszła. Test interfejsu w Chromium z atrapą IPC i pełnym adapterem renderera obejmował otwarcie demonstracji, edycję, undo/redo, wklejanie, synchronizację i przekazanie modelu do zapisu, bez błędów JavaScript. Nie jest to test natywnego Electron ani CSP/natywnych dialogów, wszystkich typów efektów wizualnych czy realnych utworów KFN.

Test wszystkich przykładów z odtwarzacza (po sklonowaniu jego repozytorium):

```sh
# Linux / macOS
KARAJOY_EXAMPLES=/sciezka/do/KaraJoy/examples npm run test:compat
# PowerShell
$env:KARAJOY_EXAMPLES='C:\\KaraJoy\\examples'
npm run test:compat
```

## Nowość w 0.3.1 — sylabizacja angielska

- W oknie **Wklej tekst piosenki** wybierz **Sylaby (EN)**. Ten sam wybór jest dostępny obok importu LRC/SRT. Oba pola są zsynchronizowane; preferencja jest zapamiętywana lokalnie. Domyślnie pozostaje PL.
- Heurystyka EN uwzględnia grupy samogłosek, nieme końcowe `e`, końcówki `-ed`, `-es`, `-le`, zbitki spółgłosek i ręcznie dobrane wyjątki często spotykane w tekstach piosenek. Przykłady: `beau|ti|ful`, `to|geth|er`, `for|ev|er`, `run|ning`, `love`.
- Zachowuje pisownię, wielkość liter, odstępy, interpunkcję oraz apostrofy w skrótach. Separator `|` nadal umożliwia ręczny podział.
- Nie jest to słownik wymowy: wymowa nieregularna, akcenty i śpiewane wydłużenia wymagają czasem korekty. Importowane czasy sylab są nadal szacunkowe. Istniejące segmenty KJ nie są automatycznie zmieniane. Format KJ i renderer pozostały bez zmian.
- Testy: `npm test` obejmuje nowe przypadki EN i zachowanie dotychczasowej sylabizacji PL. Dodatkowy test `python scripts/smoke-syllables.py` przeszedł w Chromium z atrapą IPC i pamięci preferencji: wklejanie EN, import LRC i powrót do PL. Dotychczasowy `smoke-browser.py` również przeszedł. Natywny Electron pozostaje nieprzetestowany.

## Ograniczenia i kolejne kroki

- Natywne testy Electron, zgodność z rzeczywistymi piosenkami i porównania klatek Player/Studio nadal wymagają weryfikacji. Podgląd używa oryginalnych funkcji renderera, lecz nie gwarantuje identycznych klatek w każdej sytuacji (zwłaszcza stanowe wizualizacje MilkDrop, kodeki i czcionki). Funkcje operatora odtwarzacza, takie jak prowadnice i odliczanie przerw, nie są częścią edytora sceny.
- Sylabizacja PL/EN jest heurystyką, nie słownikiem fonetycznym; nie rozpoznaje automatycznie wokalu. Import napisów nie dostarcza dokładnej synchronizacji sylab. CD+G pozostaje warstwą grafiki, nie edytowalnym tekstem.
- Klatki kluczowe i krzywe są edytowane w osobnym panelu (nie bezpośrednio na głównej osi czasu). Brak swobodnych uchwytów Béziera, edytora MilkDrop, edytora wszystkich zdarzeń paginacji i pełnych szablonów projektów. Nieedytowane właściwości zachowuje zapis. Limit archiwum 256 MiB.
- Mikser jest lokalnym odsłuchem, nie eksporterem miksu. Ścieżki synchronizują się do wybranego zegara transportu, bez gwarancji synchronizacji co do pojedynczej próbki.
- Odtwarzacz nie został zmodyfikowany. Format: https://github.com/tsanecki/KaraJoy/blob/main/docs/KJ-1.0.md

Dodatkowy test Effect Designer: `python scripts/smoke-effects.py` (przeciąganie klatki, Undo, zmiana krzywej sprite, edycja przejścia obrazu, renderowanie i zapis modelu). Oba testy przeglądarkowe uruchomiono w Chromium z atrapą IPC i bez CSP, a nie w natywnym Electron.

Opcjonalny test przeglądarkowy: `pip install playwright`, `playwright install chromium`, `python scripts/smoke-browser.py` (lub ustaw `CHROMIUM_PATH` na lokalny Chromium).
