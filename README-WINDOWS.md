# KaraJoy Studio 0.4.2 — instalator Windows x64 z AI

## Budowanie pod Linuksem (x86_64)

Wariant domyślny używa obrazu Docker `electronuserland/builder:wine`, więc nie trzeba
instalować Wine ani Node.js na hoście. Potrzebny jest działający Docker z uprawnieniami
bieżącego użytkownika, Internet, curl, tar, unzip, sha256sum i Python 3 (tylko do
odczytu sumy kontrolnej). W Debianie/Ubuntu:

```bash
sudo apt update
sudo apt install docker.io curl unzip python3 ca-certificates
sudo systemctl enable --now docker
# Jeśli docker info zwraca brak uprawnień, skonfiguruj dostęp do Dockera.
# Uwaga: grupa docker daje uprawnienia równoważne root.
cd KaraJoy-Studio-0.4.2
chmod +x build-windows.sh
./build-windows.sh
```

Wynik: `dist/KaraJoy-Studio-0.4.2-Windows-x64-AI-Setup.exe` (oraz plik blockmap,
jeśli wygeneruje go electron-builder). Skrypt wyświetla sumę SHA-256 instalatora.
W Dockerze powstałe pliki mogą należeć do root. Jeśli trzeba, zmień właściciela
wyłącznie katalogów `dist` i `.build-cache`, nie całego systemu.

Alternatywa: zainstaluj lokalnie Node.js >=22, npm, Wine z obsługą win32/win64,
(w zależności od dystrybucji również wine32/wine64), a potem:

```bash
./build-windows.sh --local
```

`./build-windows.sh --prepare-only` przygotowuje zasoby w `vendor/` bez budowania.
Następnie `npm install` i `npm run build:win:ai` budują instalator przy gotowym
środowisku. `npm run build:win:editor-only` pozostaje osobnym wariantem bez AI.
`KARAJOY_BUILDER_IMAGE` pozwala przypiąć obraz Docker do konkretnego tagu/digestu.
`KARAJOY_BUILD_CACHE` zmienia położenie pamięci podręcznej pobranych archiwów.
Skrypt nie kopiuje Linuxowego Pythona ani Linuxowych kół do instalatora Windows.

## Co robi instalator na Windows

- Instaluje aplikację Electron i prywatną, 64-bitową dystrybucję Python 3.11.
- Instaluje FFmpeg i FFprobe; w razie potrzeby instaluje Microsoft Visual C++
  Redistributable (może pojawić się okno UAC z prośbą o uprawnienia administratora).
- W prywatnym Pythonie instaluje PyTorch i TorchAudio 2.5.1 CPU, faster-whisper,
  Demucs, librosa, SoundFile i ich zależności. Nie wymaga ręcznego uruchamiania pip.
- Weryfikuje import bibliotek, API forced_align oraz działanie ffmpeg/ffprobe.
- Pyta o pobranie domyślnych modeli Whisper small, Demucs htdemucs i dodatkowo
  eksperymentalnego MMS. Przy wyborze wszystkich modeli pobiera także ich wagi.
  Pozostałe modele Whisper można pobrać z poziomu edytora. Instalacja cicha `/S`
  instaluje biblioteki bez automatycznego pobierania modeli.
- Studio odnajduje własny interpreter, FFmpeg i pamięć modeli automatycznie.
  Nie zmienia systemowego Pythona ani systemowego PATH.

**To instalator z automatyczną konfiguracją online, nie kompletna paczka offline.**
Sam plik EXE zawiera aplikację, Python, FFmpeg i instalator VC++, ale pip pobiera
Windowsowe biblioteki i (za zgodą) wagi modeli na komputerze docelowym.
Zarezerwuj orientacyjnie 10–15 GB wolnego miejsca, zależnie od wybranych modeli.
Po pobraniu wymaganych modeli można pracować offline. CUDA nie jest instalowana;
wersja CPU nie wymaga karty NVIDIA. Zaawansowani użytkownicy nadal mogą ustawić
`KARAJOY_PYTHON` na osobne, samodzielnie skonfigurowane środowisko GPU.

## Diagnostyka i ponowna instalacja

Instalator zapisuje `%LOCALAPPDATA%\KaraJoyStudio\AI\setup.log` oraz
`setup-native.log`. W razie błędu nie oznacza środowiska AI jako gotowego i zgłasza
niepowodzenie instalacji. Pliki aplikacji mogą pozostać na dysku — powtórz instalację.
Naprawę można również wykonać z PowerShell, po przejściu do rzeczywistego katalogu
`resources\win-ai` w instalacji aplikacji:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-ai.ps1 -IncludeMMS
```

Bez `-IncludeMMS` pobierane są tylko domyślne Whisper i Demucs. `-SkipModels`
instaluje same biblioteki. Pamięć modeli jest w `%LOCALAPPDATA%\KaraJoyStudio\AI\models`;
nie jest kasowana przy aktualizacji ani odinstalowaniu aplikacji. Usuń ten katalog
ręcznie, jeśli chcesz odzyskać miejsce po odinstalowaniu.

## Źródła i dystrybucja

- Python: https://github.com/astral-sh/python-build-standalone/releases/tag/20261211
  — przypięty artefakt i SHA-256 z wydania.
- FFmpeg: https://www.gyan.dev/ffmpeg/builds/ — ZIP release essentials i publikowany
  SHA-256. Wersja FFmpeg jest ruchoma, a pobrany ZIP i jego suma są zachowane w cache.
  Aby odświeżyć oba, usuń odpowiadające sobie dwa pliki z cache.
- VC++: https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist — oficjalny
  instalator Microsoft, podpis Authenticode sprawdzany przed uruchomieniem.
- NSIS: https://www.electron.build/v26/docs/nsis/ — hook customInstall.
- PyTorch: https://download.pytorch.org/whl/cpu ; biblioteki: https://pypi.org/ .

Skrypt zachowuje dokumentację/licencje dystrybucji Pythona i FFmpeg. Przed publiczną
redystrybucją instalatora zapewnij zgodność z licencjami dołączonych bibliotek,
FFmpeg (GPLv3; dostarcz odpowiednie źródła i informacje licencyjne), Python i Microsoft.
Modele pobierają się z ich źródeł, nie są redystrybuowane w EXE; przed komercyjnym
użyciem sprawdź licencję każdego modelu, szczególnie MMS.

## Stan weryfikacji

Sprawdzono składnię Bash i JS oraz testy regresji wyboru interpretera, cache modeli
i zgodności KJ. Nie zbudowano ani nie uruchomiono natywnego EXE w środowisku testowym
(brak Docker/Wine i dostępu do pobrań). PowerShell, instalacja zależności na Windows
oraz pełna inferencja modeli wymagają testu na czystej maszynie Windows x64.
Pakiet nie jest podpisany cyfrowo certyfikatem wydawcy; Windows może pokazać SmartScreen.
