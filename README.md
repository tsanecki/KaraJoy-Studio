# KaraJoy Studio 0.4.2 — AI Progress

**Nowość:** panel postępu pokazuje ukończone/wybrane etapy, czas od startu, stan każdego zadania i przybliżony procent przetworzonego audio w Demucs, Whisper oraz fazie emisji MMS. Podczas ładowania modeli, dopasowania CTC i analizy BPM wskaźnik jest nieokreślony. Pasek ogólny liczy etapy, nie szacuje czasu do końca. Po błędzie lub anulowaniu panel pozostaje widoczny; nie jest to cache ani mechanizm wznawiania.

Dla faster-whisper 1.2.1 dodano ograniczenie `av>=11,<19` również w konfiguracji instalatora Windows. W istniejącym środowisku wykonaj `python -m pip install "av>=11,<19"`.

Testy: `npm test`, `python scripts/test-ai-progress.py` (bez modeli), `python scripts/smoke-ai.py` (Chromium, symulowane IPC).

## Windows AI installer (od 0.4.1)

**Nowość:** [cross-build instalatora Windows z Linuksa](README-WINDOWS.md). Uruchom `./build-windows.sh`; biblioteki AI instalują się automatycznie na Windowsie.

# KaraJoy Studio 0.4.0 — AI Assistant (preview)

Desktopowy edytor piosenek `.kj` dla KaraJoy. Działa lokalnie, bez konta i wysyłania nagrań do usług AI. Opcjonalne pobranie wag modeli wymaga internetu. Electron + JavaScript + HTML Canvas; bez frameworka UI. Jest to wersja rozwojowa, nie stabilne wydanie produkcyjne.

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

## Nowość w 0.4.0 — AI Assistant

Zwykły edytor działa bez Pythona. Funkcje AI są opcjonalne i uruchamiane w osobnym procesie. **Nie ma klucza API ani wysyłania audio do chmury.** Wagi modeli nie są zawarte w ZIP. Przełącznik pobierania modeli jest domyślnie wyłączony; przy pierwszym użyciu zezwól na pobranie lub przygotuj cache wcześniej. Po pobraniu można wyłączyć internet. Worker ustawia tryb offline HF i blokuje internetowe połączenia socket w Pythonie, ale nie jest to piaskownica systemowa dla zewnętrznych bibliotek. Jeżeli wymagana jest absolutna izolacja, odłącz sieć lub użyj zapory.

### Instalacja AI (zalecane Python 3.11, FFmpeg w PATH)

Demucs i MMS zależą od API TorchAudio dostępnego w 2.5/2.6; poniżej wariant CPU z przypiętymi zgodnymi wersjami. Nie aktualizuj osobno torch i torchaudio. Dla CUDA zainstaluj odpowiadające sobie koła z oficjalnej instrukcji PyTorch i sterownik NVIDIA; faster-whisper potrzebuje również właściwych bibliotek CUDA/cuDNN dla CTranslate2. GPU nie jest wymagane.

Windows (PowerShell, z katalogu projektu):

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install -r src/ai/requirements.txt
$env:KARAJOY_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
npm start
```

Linux / macOS (na macOS użyj domyślnego indeksu PyPI zamiast indeksu CPU):

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu
.venv/bin/python -m pip install -r src/ai/requirements.txt
export KARAJOY_PYTHON="$PWD/.venv/bin/python"
npm start
```

Wybór `KARAJOY_PYTHON` jest ścieżką do interpretera, nie poleceniem shell. Ustaw ją przy uruchamianiu aplikacji. Jeśli zmienna nie jest ustawiona, używany jest `python` (Windows) lub `python3`. Standardowe wydania Linux/macOS i wariant Windows editor-only nie instalują Pythona, FFmpeg ani modeli. Nowy wariant Windows AI automatyzuje tę konfigurację — patrz README-WINDOWS.md. W razie problemu z instalacją Demucs/Whisper można zainstalować tylko `librosa` i `soundfile` i używać samej analizy rytmu. Modele mogą wymagać kilku GB miejsca, pobieranie jest opcjonalne, a analiza na CPU może trwać znacznie dłużej niż długość utworu. Sprawdź licencje modeli, szczególnie MMS, przed użyciem komercyjnym lub dystrybucją wag.

### Kreator piosenki

1. Wybierz **Nowy → + Audio** i wskaż MP3/WAV lub otwórz istniejący KJ.
2. Kliknij **AI Assistant**, wybierz ścieżkę, język (Auto / PL / EN), model Whisper i CPU/CUDA.
3. Zaznacz wybrane zadania: Demucs (htdemucs, dwa MP3 192 kb/s), faster-whisper (rozpoznawanie słów i granic czasowych), librosa (BPM i uderzenia). Domyślnie wszystkie trzy są włączone. Pierwsze uruchomienie może wymagać zgody na pobranie wag.
4. Opcjonalnie wklej poprawny tekst. Domyślne dopasowanie wykorzystuje monotoniczne kotwice słów ASR (LCS); niedopasowane słowa interpolowane. Aby wykonać akustyczne forced alignment zamiast samych kotwic, wybierz jawnie PL lub EN, zaznacz **MMS** i wpisz tekst bez cyfr (liczby słownie). Whisper można wtedy wyłączyć. MMS wykorzystuje TorchAudio MMS_FA, emisje Wav2Vec2 w oknach 20 s oraz CTC dla całego tekstu, z limitem 20 min nagrania i 12 tys. znaków znormalizowanych. Granice okien mogą pogarszać dokładność. Polski tekst jest romanizowany uproszczonym usuwaniem znaków diakrytycznych. MMS wymaga osobnego modelu i dokładnego tekstu zgodnego z nagraniem. Ten tryb jest eksperymentalny i nie został przetestowany z pobranymi wagami.
5. Uruchom analizę. Pasek jest nieokreślony (brak wiarygodnego procentu dla wszystkich etapów); komunikaty pokazują aktualny etap. Anuluj zatrzymuje proces roboczy. Wyniki są przetrzymywane tymczasowo, bez modyfikowania projektu.
6. Sprawdź podgląd tekstu, liczbę wierszy, zgodność kotwic, BPM i przerwy. Zmień tryb PL/EN/słowa i kliknij Przelicz dopasowanie. Zmiana tekstu po MMS wymaga ponownego MMS, chyba że jest dostępny wynik Whisper do dopasowania kotwic.
7. Zastosuj wybrane wyniki. Ścieżki wokalu i podkładu są dodawane jako nowe zasoby; opcjonalnie podkład staje się pierwszą (domyślną) ścieżką odtwarzacza. Oryginał zostaje. Tekst trafia do nowej warstwy, nie nadpisuje starej; usuń lub przenieś starą warstwę, jeśli nie jest potrzebna. Przesłuchaj i skoryguj czasy na timeline. Zapisz `.kj`.

**KJ bez zmian:** wyniki tekstowe to standardowe `lyrics.lines[].segments[]` w milisekundach, ścieżki to zwykłe audio w manifeście. Opcjonalne `manifest.extensions.studioAI` przechowuje metodę, język, BPM, znaczniki uderzeń i potencjalne przerwy (≥5 s bez rozpoznanego tekstu, nie dowód braku śpiewu). Znaczniki pojawiają się w linijce osi czasu przy właściwej ścieżce. Odtwarzacz nie wymaga AI ani Pythona. Zastosowanie podlega Undo/Redo i autosave. Uwaga na limit KJ 256 MiB.

**Dokładność:** Whisper jest modelem mowy, a śpiew, wielogłos, pogłos i głośna muzyka obniżają jakość. Czasy słów są przybliżone; sylaby mają interpolowane czasy w obrębie słowa. MMS to rzeczywiste wymuszone dopasowanie akustyczne słów, ale nie gwarantuje wyrównania fonemów ani dokładnej synchronizacji śpiewu. Separator `|` w tekście referencyjnym pozwala ręcznie wskazać podział (nie czas). Rytm jest szacunkiem, może być pół- lub dwukrotny względem odczuwanego tempa. Przerwy wynikają z luk tekstowych, a nie osobnego klasyfikatora instrumentalnego.

### Testy AI i źródła

- `npm test`: 34 zaliczone, 1 pominięty (brak przykładów z odtwarzacza). Testy AI sprawdzają dopasowanie kotwic, zachowanie pisowni i sylabizację, wczytanie wyniku MMS, protokół procesu, anulowanie, walidację i zapis KJ przez oryginalny kodek.
- `python scripts/smoke-ai.py`: test Chromium z symulowanym wynikiem ASR/IPC, zastosowanie tekstu, rytmu, zapis i cofanie. `studio-ai-preview.png` pokazuje ten test, nie prawdziwe rozpoznanie muzyki.
- Rzeczywista analiza rytmu librosa na syntetycznym 16-sekundowym sygnale 120 BPM: 117,5 BPM, 29 znaczników. Nie pobierano wag Demucs, Whisper ani MMS i nie wykonano ich pełnej inferencji. Natywny Electron i instalatory również nie zostały uruchomione. Funkcje AI oparte na modelach wymagają testów na realnych utworach i docelowym środowisku.
- Dokumentacja integracji: https://github.com/facebookresearch/demucs ; https://github.com/SYSTRAN/faster-whisper ; https://docs.pytorch.org/audio/2.5.0/tutorials/forced_alignment_for_multilingual_data_tutorial.html ; https://librosa.org/doc/latest/generated/librosa.beat.beat_track.html .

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

Rewizja renderowania tekstu: `a695f3ec390c881ec17d8895f68aa0fd17b84771` (https://github.com/tsanecki/KaraJoy). Renderowanie tła, multimediów, wizualizacji oraz wskaźniki tekstowe pozostają z poprzedniej rewizji `d0142bd2b04e5987c2524cca94fe3309fb386629`. Moduły upstream mają sumy Git blob zapisane w `scripts/player-sha.json`; `scripts/player-text-pins.json` zapisuje obie rewizje, sumy fragmentów i oryginalnego importera. Importer KFN wyłącza trzy zmiany dotyczące tła z nowszej rewizji. `src/upstream/render-functions.txt` zawiera funkcję rysowania tekstu z nowego odtwarzacza oraz pozostałe funkcje z poprzedniej rewizji; `scripts/renderer-adapter.txt` to adapter Studio. `src/upstream/browser.js` jest generowany z tych plików.

Aktualizacja obejmuje ukośne trajektorie KFN, stałą prędkość przesuwania, nowy czas efektu sylab, projekcję tekstu i styl czcionki (w tym kursywę z zakodowanych parametrów KFN). W Projektancie efektów można regulować wektor ruchu profilu ukośnego lub przywrócić zwykłą krzywą. Istniejące pliki KJ nie są automatycznie migrowane: aby uzyskać nowe parametry importu dla dawniej skonwertowanych KJ, ponownie zaimportuj źródłowy KFN. Zachowaj kopię wcześniejszej edycji. Renderowanie pozostaje przybliżeniem KFN, ale Studio używa tych samych funkcji tekstowych co odtwarzacz.

```sh
npm run build:renderer
npm run sync:player
# Alternatywnie, z lokalnej kopii KaraJoy w przypiętej rewizji tekstu (lub po poprawce samego tła):
node scripts/sync-player.cjs /sciezka/do/KaraJoy
```

## Testy

```sh
npm test
npm run check
node examples/generate.cjs
```

W środowisku przygotowania wersji 0.4.0: 34 testy Node przeszły, 1 pominięty (brak oryginalnych plików demonstracyjnych). Testy obejmują m.in. dwukierunkową zgodność archiwum z oryginalnym kodekiem, zachowanie danych KJ 1.5, syntetyczny KFN ZIP, sumy źródeł upstream, odzyskiwanie, LRC/SRT, sylabizację i operacje czasowe. Kontrola składni wszystkich plików JS/CJS przeszła. Test interfejsu w Chromium z atrapą IPC i pełnym adapterem renderera obejmował otwarcie demonstracji, edycję, undo/redo, wklejanie, synchronizację i przekazanie modelu do zapisu, bez błędów JavaScript. Nie jest to test natywnego Electron ani CSP/natywnych dialogów, wszystkich typów efektów wizualnych czy realnych utworów KFN.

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
- Sylabizacja PL/EN jest heurystyką, nie słownikiem fonetycznym; nawet przy użyciu AI czasy sylab są interpolowane między granicami słów. Import napisów nie dostarcza dokładnej synchronizacji sylab. CD+G pozostaje warstwą grafiki, nie edytowalnym tekstem.
- Klatki kluczowe i krzywe są edytowane w osobnym panelu (nie bezpośrednio na głównej osi czasu). Brak swobodnych uchwytów Béziera, edytora MilkDrop, edytora wszystkich zdarzeń paginacji i pełnych szablonów projektów. Nieedytowane właściwości zachowuje zapis. Limit archiwum 256 MiB.
- Mikser jest lokalnym odsłuchem, nie eksporterem miksu. Ścieżki synchronizują się do wybranego zegara transportu, bez gwarancji synchronizacji co do pojedynczej próbki.
- Odtwarzacz nie został zmodyfikowany. Format: https://github.com/tsanecki/KaraJoy/blob/main/docs/KJ-1.0.md

Dodatkowy test Effect Designer: `python scripts/smoke-effects.py` (przeciąganie klatki, Undo, zmiana krzywej sprite, edycja przejścia obrazu, renderowanie i zapis modelu). Oba testy przeglądarkowe uruchomiono w Chromium z atrapą IPC i bez CSP, a nie w natywnym Electron.

Opcjonalny test przeglądarkowy: `pip install playwright`, `playwright install chromium`, `python scripts/smoke-browser.py` (lub ustaw `CHROMIUM_PATH` na lokalny Chromium).

### Text particles (KJ 1.6)

Both KaraJoy and Studio support `drip`, `explode`, `sparks` (streaks), `glitter` (twinkling stars), `bubbles` (rising outlined bubbles), and `confetti` (rotating colored strips). Studio exposes these in Effects → Text, for a layer, row, or syllable. The nearest declaration replaces inherited effects; an empty array disables them. Up to six distinct types can be combined.

Common parameters: `trigger` (`start`/`end` of syllable), `duration` (100–5000 ms), `count` (1–96), `gravity` (−1200…1200), `speed` (0–800), `size` (1–16), `seed` (integer 0…4294967295), optional `color` (#RRGGBB or #RRGGBBAA), and `colorVariation` (0–100% hue rotation on the HSV wheel). Drip requires a color. Negative gravity lifts particles; bubbles rise by default. White/gray stays achromatic under hue rotation. Effects use absolute song time and seeded randomness, so seeking produces the same result in the player and Studio. Requires manifest feature `text-particles-v1`.
