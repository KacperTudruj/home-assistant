# Lokalna usługa STT — tylko Windows PC

Ten katalog uruchamiaj na mocnym komputerze z Windows i RTX 2070, nigdy na serwerze
Home Assistant. Usługa jest małym serwerem HTTP z biblioteki standardowej Pythona,
z `faster-whisper` / CTranslate2 do rozpoznawania mowy. Nie wymaga FastAPI, PyTorch,
Dockera ani osobnego programu FFmpeg. PyAV dostarcza dekoder audio.

Punkt startowy dla RTX 2070: wielojęzyczny model **small**, `device=cuda`,
`compute_type=int8_float16`, jeden zapis audio naraz. Nie wybieraj `small.en` — służy
do angielskiego. Język usługi jest ustawiony na `pl`; model transkrybuje zamiast tłumaczyć.
Jeśli Ollama zajmuje całą pamięć karty, zwolnij VRAM lub użyj mniejszego modelu STT,
np. wielojęzycznego `base`, pobranego do osobnego katalogu. Nie ma automatycznego
przełączania obliczeń na serwer Home Assistant.

## 1. Instalacja na Windows

Zainstaluj na PC:

- Python **3.12 x64** z [python.org](https://www.python.org/downloads/windows/).
- Aktualny sterownik NVIDIA obsługujący RTX 2070.
- Biblioteki **CUDA 12.x / cuBLAS** i **cuDNN 9 dla CUDA 12**. Wersje przypięte w
  `requirements.txt` to `faster-whisper 1.2.1` oraz `CTranslate2 4.6.0`.
- Visual C++ Redistributable x64, jeśli brakuje runtime Microsoft.

Korzystaj z oficjalnych instalatorów NVIDIA:
[CUDA Toolkit](https://developer.nvidia.com/cuda-toolkit-archive),
[cuDNN](https://developer.nvidia.com/cudnn-downloads).
Sama działająca Ollama albo wersja CUDA wyświetlona przez `nvidia-smi` nie oznacza,
że Python ma dostęp do wymaganych bibliotek DLL. Szczegóły wymagań:
[faster-whisper 1.2.1](https://pypi.org/project/faster-whisper/1.2.1/),
[CTranslate2](https://opennmt.net/CTranslate2/installation.html).

W PowerShell przejdź do tego katalogu w lokalnej kopii repozytorium i wykonaj:

```powershell
py -3.12 -m venv .venv
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Nie trzeba aktywować venv ani zmieniać ExecutionPolicy. Jeśli katalogi bibliotek CUDA
i cuDNN nie są jeszcze widoczne w `PATH`, dodaj je wyłącznie w tej sesji:

```powershell
$sttCudaBin = Read-Host 'Pełny katalog bin CUDA 12 z cublas64_12.dll'
$sttCudnnBin = Read-Host 'Pełny katalog bin cuDNN 9 dla CUDA 12 z cudnn64_9.dll'
$env:PATH = "$sttCudaBin;$sttCudnnBin;$env:PATH"

& .\.venv\Scripts\python.exe -c "import ctypes; ctypes.WinDLL('cublas64_12.dll'); ctypes.WinDLL('cudnn64_9.dll'); print('DLL OK')"
& .\.venv\Scripts\python.exe -c "import ctranslate2; print(ctranslate2.get_supported_compute_types('cuda'))"
```

Wynik drugiej komendy powinien obejmować `int8_float16`. Nie mieszaj bibliotek cuDNN 8/9
ani CUDA 12/13; dobierz DLL dla przypiętej pary zależności. Nie pobieraj przypadkowych DLL.

## 2. Jednorazowe pobranie modelu na PC

Z tego samego katalogu w PowerShell:

```powershell
$env:STT_MODEL_PATH = Join-Path (Get-Location) 'models\faster-whisper-small'
@'
import os
from huggingface_hub import snapshot_download
snapshot_download("Systran/faster-whisper-small", local_dir=os.environ["STT_MODEL_PATH"])
'@ | & .\.venv\Scripts\python.exe -
```

To jednorazowe pobranie wag z Hugging Face na Windows PC, bez wysyłania nagrań.
Zachowaj cały katalog modelu, w tym tokenizer i konfigurację, nie tylko `model.bin`.
Wagi i venv są ignorowane przez lokalny `.gitignore`.

Po pobraniu można uruchamiać usługę offline. Kod wymaga istniejącego lokalnego modelu
i używa `local_files_only=True`; nie pobiera modeli przy żądaniach transkrypcji.

## 3. Token i uruchomienie

Wygeneruj raz długi losowy token na PC i zachowaj go w menedżerze sekretów. Komenda
poniżej wypisuje token do Twojego prywatnego terminala — nie zapisuj go w repozytorium:

```powershell
& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
```

Ustaw ten sam token w usłudze Windows i w backendzie jako `STT_API_TOKEN`.
Minimalna długość to 32 znaki bez białych znaków. Usługa nie czyta plików `.env`.
Przy każdym uruchomieniu, w PowerShell w tym katalogu:

```powershell
$sttSecret = Read-Host 'STT_API_TOKEN z menedżera sekretów' -AsSecureString
$env:STT_API_TOKEN = [System.Net.NetworkCredential]::new('', $sttSecret).Password
$env:STT_HOST = Read-Host 'Adres IPv4 tego komputera Windows w LAN'
$env:STT_PORT = '8765'
$env:STT_MODEL_PATH = Join-Path (Get-Location) 'models\faster-whisper-small'
$env:HF_HUB_OFFLINE = '1'
$env:HF_HUB_DISABLE_TELEMETRY = '1'

# Sprawdź, czy port nie jest już zajęty. W razie konfliktu wybierz inny i zmień URL backendu.
Get-NetTCPConnection -State Listen -LocalPort 8765 -ErrorAction SilentlyContinue

& .\.venv\Scripts\python.exe server.py
```

Jeśli ustawiałeś katalogi DLL tylko w poprzedniej sesji, ustaw `PATH` ponownie.
Bez `STT_HOST` usługa nasłuchuje wyłącznie na loopback; do LAN wpisz prawdziwy IP komputera.
`STT_HOST` musi być adresem posiadanym przez Windows. Nie jest adresem serwera Linux.
Nie uruchamiamy usługi jako zadania systemowego ani nie instalujemy jej automatycznie.
Zakończenie: `Ctrl+C`; łagodne zamknięcie czeka na zakończenie obsługi plików tymczasowych.

## 4. Zapora Windows — dostęp tylko z serwera

W PowerShell **jako administrator**, w tym katalogu, utwórz wąską regułę:

```powershell
$sttPcIp = Read-Host 'Adres IPv4 komputera Windows w LAN'
$sttPythonPath = (Resolve-Path .\.venv\Scripts\python.exe).Path
New-NetFirewallRule -DisplayName 'Tudruj STT from home server' `
  -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 `
  -LocalAddress $sttPcIp -RemoteAddress 192.168.1.20 `
  -Program $sttPythonPath -Profile Private
```

`192.168.1.20` to obecny adres serwera, nie adres PC. Jeśli wybrałeś inny port STT,
zmień również regułę. Sieć domowa powinna być profilem prywatnym. Sprawdź wcześniejsze,
szersze reguły zezwalające na cały Python/port — dodanie wąskiej reguły ich nie unieważnia.
Nie zezwalaj globalnie na Pythona w sieciach publicznych. Portu nie przekierowuj na routerze
do Internetu. Telefon łączy się tylko z backendem przez HTTPS, a nie bezpośrednio z STT.

Połączenie backend → STT w tej wersji używa HTTP w zaufanym LAN, z tokenem Bearer.
Token kontroluje dostęp, nie szyfruje tego odcinka. Nie udostępniaj tej usługi poza zaufaną
siecią; zewnętrzny dostęp wymagałby osobnej konfiguracji TLS/VPN.

## API i pliki tymczasowe

- `GET /health` — wymaga `Authorization: Bearer <token>`.
- `POST /transcribe` — ten sam token, surowe audio w body, `Content-Length` wymagany.
- Content-Type: `audio/webm`, `audio/ogg` lub `audio/mp4`; również z parametrem kodeka.
- Maksymalnie **5 MiB** pliku i **60 sekund rzeczywiście zdekodowanego audio**.
- Sukces: `{"text":"Rozpoznana polska wypowiedź","language":"pl"}`.
- Brak mowy: 422; zbyt duże/długie audio: 413; zajęta usługa: 429.

Na PC powstaje losowy katalog `tudruj-stt-*` w systemowym katalogu tymczasowym. Jest usuwany
po odpowiedzi modelu lub błędzie. Usługa nie tworzy archiwum nagrań ani logów z audio,
tekstem i tokenem. Nie wymusza dostępu do mikrofonu Windows — przetwarza tylko otrzymany plik.
Przy awaryjnym zabiciu procesu/zaniku zasilania mechanizm sprzątania nie może się wykonać;
może pozostać plik w systemowym temp. Normalnie zatrzymuj usługę przez `Ctrl+C`.

## Testy bez modelu

Z tego katalogu, nawet bez zależności GPU (wystarczy Python):

```powershell
py -3.12 -m unittest discover -s tests -p 'test_*.py' -v
```

Testy HTTP sprawdzają token, limity, usuwanie plików i blokadę równoległych żądań.
Testy silnika używają atrap dekodera/modelu; nie zastępują próby z rzeczywistym mikrofonem,
PyAV, sterownikiem CUDA i modelem na docelowym PC.
