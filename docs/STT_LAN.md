# Dyktowanie wiadomości w czacie AI

Przepływ: **Samsung S23+ / Chrome → HTTPS :8443 → backend Node → STT na Windows PC →
edytowalny tekst → ręczne „Wyślij” → dotychczasowa Ollama**.

STT działa wyłącznie na mocnym PC z Windows. Backend jest klientem HTTP, nie instaluje
Pythona, Whispera, modeli ani usług GPU. Compose, Caddy i schemat bazy nie wymagają zmian.
Istniejący czat tekstowy, historia, Basic Auth i Ollama działają jak wcześniej.
`.dockerignore` wyklucza cały katalog usługi Windows z obrazu API, także lokalne wagi i venv.

## Użycie na telefonie

1. Otwórz `https://192.168.1.20:8443/ai-chat`, zaufaj wcześniej lokalnemu CA zgodnie z
   [instrukcją HTTPS](HTTPS_LAN.md) i zaloguj się dotychczasowym Basic Auth.
2. Wybierz lub utwórz rozmowę. Naciśnij **Nagraj**. Dopiero wtedy przeglądarka prosi
   o mikrofon. Nie ma ciągłego nasłuchiwania, wake word ani przeglądarkowej usługi Google.
3. Powiedz wiadomość po polsku i naciśnij **Zakończ**. **Anuluj** odrzuca nagranie.
   Po 55 sekundach nagrywanie kończy się automatycznie. Opuszczenie/ukrycie strony
   podczas nagrywania anuluje je i zwalnia mikrofon.
4. Po transkrypcji tekst zostaje dopisany do pola wiadomości. Możesz go poprawić.
   Dopiero **Wyślij** zapisuje wiadomość w rozmowie i wywołuje Ollamę.

Podczas nagrywania i transkrypcji wybór rozmowy oraz wysyłanie są blokowane, aby tekst nie
trafił do innej rozmowy. Błędy STT nie usuwają już wpisanego tekstu ani historii.
Po anulowaniu spóźniona odpowiedź STT jest ignorowana. Anulowanie uploadu nie musi przerwać
trwających obliczeń GPU na PC; taka operacja zakończy się i posprząta plik, ale wynik nie
jest wstawiany do czatu. Przy przepełnieniu 4000 znaków tekst trzeba skrócić przed wysłaniem.

Na HTTP w LAN mikrofon nie działa — wymaga bezpiecznego kontekstu. Brak zgody, brak mikrofonu,
zajęty mikrofon, nieobsługiwany format, wyłączony PC i timeout mają osobne komunikaty.
Uprawnienia: Android **Ustawienia → Aplikacje → Chrome → Uprawnienia → Mikrofon** oraz
Chrome **Ustawienia → Ustawienia witryn → Mikrofon**. Telefon musi uznawać certyfikat za
zaufany; zaakceptowanie błędu certyfikatu nie zastępuje instalacji lokalnego CA.

## Windows PC — osobna instalacja

Pełne komendy instalacji CUDA/cuDNN, venv, modelu, tokenu, uruchomienia i wąskiej reguły
Zapory Windows są w [pc-services/stt/README.md](../pc-services/stt/README.md).
Wybrano `faster-whisper 1.2.1` z `CTranslate2 4.6.0`, modelem wielojęzycznym `small`
i GPU `int8_float16` jako punkt startowy dla RTX 2070. Wydajność i współdzielenie VRAM
z Ollamą wymagają sprawdzenia na docelowej karcie.

Pierwsze pobranie modelu wymaga Internetu na PC. Podczas transkrypcji model jest wczytywany
z lokalnego katalogu i nie korzysta z zewnętrznego API; nie jest używane `SpeechRecognition`
ani `webkitSpeechRecognition`. Do STT trafia tylko nagranie, bez historii/persony rozmowy.

## Konfiguracja backendu

Ręcznie ustaw poza kodem w **serwerowym** `.env.local`:

```dotenv
STT_BASE_URL=http://<IP_KOMPUTERA_WINDOWS_W_LAN>:8765
STT_API_TOKEN=<TEN_SAM_LOSOWY_TOKEN_CO_NA_WINDOWS_MINIMUM_32_ZNAKI>
```

Backend czyta zmienne środowiskowe, a istniejący Compose przekazuje `.env.local`.
Nie zapisuj realnych wartości do Git. Token nie trafia do HTML, JS, odpowiedzi API ani
logów adaptera. Brak konfiguracji STT wyłącza tylko transkrypcję, bez blokowania czatu tekstowego.
Nie zmieniaj `OLLAMA_BASE_URL` ani `OLLAMA_MODEL`; STT jest osobną integracją.

## Ręczne wdrożenie backendu na serwerze

Po dostarczeniu plików i uzupełnieniu konfiguracji, w katalogu projektu na serwerze:

```sh
docker compose config --quiet
docker compose build api
docker compose up -d --no-deps --force-recreate api

# Sprawdza STT z kontenera bez wysyłania audio i bez wypisywania tokenu.
docker compose exec -T api node -e 'const u = new URL(process.env.STT_BASE_URL.replace(/\/$/, "") + "/health"); fetch(u, {headers: {Authorization: "Bearer " + process.env.STT_API_TOKEN}, signal: AbortSignal.timeout(5000)}).then(r => {if (!r.ok) throw new Error("HTTP " + r.status); console.log("STT dostepne");}).catch(() => {console.error("Blad polaczenia lub tokenu STT"); process.exitCode = 1;})'
```

Nie potrzeba migracji bazy ani przebudowy Caddy. Istniejące HTTPS `:8443` pozostaje na
obecnym proxy. Jeśli HTTPS nie było jeszcze uruchomione, wykonaj osobną [instrukcję HTTPS](HTTPS_LAN.md).
Nie uruchamiaj serwisu z `pc-services/stt` w kontenerze API; nie wykonuj `docker:rebuild`
ani komend usuwających wolumeny. Usługę Windows uruchamiaj osobno, nie przez deploy backendu.

## Kontrakt i limity

- Backend: `POST /api/ai-chat/transcriptions`, chroniony istniejącym Basic Auth.
- Body to **surowy plik audio**, bez JSON i multipart.
- Typy: `audio/webm`, `audio/ogg`, `audio/mp4` (w tym parametry kodeka).
- Frontend wybiera obsługiwany format przez `MediaRecorder.isTypeSupported()`; dla Chrome
  na Androidzie preferowany jest WebM/Opus.
- Limit rozmiaru: 5 MiB w przeglądarce, Node i STT; Node buforuje do tego limitu w RAM.
- Limit nagrania: 55 s w UI; Windows sprawdza **60 s rzeczywistego audio po dekodowaniu**.
  Nie polegamy na długości pliku lub czasie zadeklarowanym przez klienta.
- Timeout Node → STT: 60 s; przeglądarka → backend: 75 s, bez automatycznych ponowień.
- Wynik: `200 {"text":"Polski tekst"}`, bez zapisu wiadomości i bez wywołania Ollamy.
- Błędy: 413 (rozmiar/długość), 415 (format), 422 (pusty/błędny plik lub brak mowy),
  502 (błąd STT), 503 (konfiguracja/token/PC niedostępny lub zajęty), 504 (timeout).
- Usługa Windows używa tokenu Bearer, który dodaje wyłącznie backend.

Node nie tworzy plików audio na dysku. Windows używa `TemporaryDirectory` i usuwa nagranie
także po błędzie dekodowania, limitu lub modelu. Żadna warstwa nie tworzy archiwum audio.
Ograniczenie: twarde przerwanie procesu/zasilania może pozostawić plik w systemowym temp;
łagodne zakończenie Windows przez `Ctrl+C` czeka na sprzątnięcie aktywnego żądania.

Swagger: `/api/docs`, tag **AI Chat**, endpoint transkrypcji.

## Walidacja i odbiór

Lokalnie dla backendu i przeglądarki:

```sh
npx --no-install tsc --noEmit
node -r ts-node/register --test tests/modules/ai-chat/application/*.test.cjs tests/modules/ai-chat/infrastructure/*.test.cjs tests/modules/ai-chat/interface/*.test.cjs tests/public/js/modules/ai-chat*.test.cjs
```

Testy STT bez GPU, z katalogu `pc-services/stt` na komputerze z Pythonem:

```powershell
py -3.12 -m unittest discover -s tests -p 'test_*.py' -v
```

Odbiór na S23+: zezwól na mikrofon, nagraj polskie zdanie, zatrzymaj, popraw tekst i wyślij.
Sprawdź też odmowę zgody, anulowanie, schowanie karty, wyłączony PC, ciszę i limit czasu.
Mikrofon powinien gasnąć po zakończeniu/anulowaniu; transkrypcja nie może sama wysłać wiadomości.
Po odświeżeniu zachowuje się historia wysłanych wiadomości. Niewysłany szkic nie jest
zapisywany w bazie; odświeżenie strony go usuwa.
Testy atrap nie zastępują sprawdzenia Chrome na telefonie i rzeczywistego modelu na RTX 2070.

Źródła: [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder),
[faster-whisper](https://github.com/SYSTRAN/faster-whisper),
[CTranslate2 GPU](https://opennmt.net/CTranslate2/hardware_support.html).
