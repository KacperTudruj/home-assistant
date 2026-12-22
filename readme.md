# 🏠 Tudruj Home Assistant

Hobbystyczny projekt typu **Home Assistant / domowy system**, tworzony jako plac zabaw
backendowy, architektoniczny i narracyjny.

Projekt nie jest produktem komercyjnym – to **eksperyment, nauka i frajda z budowania**.

---

## 🧠 Idea projektu

- Domowy system webowy działający w **LAN**
- Modularna architektura (feature-based)
- Backend steruje narracją i logiką
- Frontend jest prosty i „głupi”
- System posiada **komentatorów**, którzy komentują działania użytkownika

Projekt jest rozwijany **bez presji**, bez „enterprise overengineering”.

---

## 🧱 Stack technologiczny

### Backend
- Node.js
- TypeScript
- Express
- Prisma ORM
- PostgreSQL
- Docker + Docker Compose

### Frontend
- HTML
- CSS
- Vanilla JavaScript
- Brak frameworków (świadoma decyzja)

---

## 📚 Dokumentacja

- [Integracja Zigbee (Lokalna)](docs/ZIGBEE_LOCAL_INTEGRATION.md) — Przewodnik konfiguracji Zigbee2MQTT oraz integracji z backendem.
- [Czat AI przez Ollamę w LAN](docs/ai-chat.md) — zapisane rozmowy, persony, API i wdrożenie.
- [HTTPS czatu w LAN](docs/HTTPS_LAN.md) — opcjonalny port 8443, lokalny certyfikat i Samsung S23+ / Chrome.
- [Dyktowanie przez lokalne STT](docs/STT_LAN.md) — mikrofon w Chrome i osobna usługa na Windows PC z RTX 2070.

### Czat AI

Strona `/ai-chat` (kafelek **Czat AI**) udostępnia wiele rozmów z personą wybieraną przy
tworzeniu. Działa na telefonie w LAN, używa Vanilla JS i istniejącego Basic Auth
(`BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD`). Rozmowy są wspólne dla zalogowanych urządzeń.
Pełna historia i persona są zapisywane w PostgreSQL przez Prisma, a backend sam wybiera
ostatni, ograniczony fragment historii do modelu. Wiadomość użytkownika pozostaje zapisana
także po błędzie Ollamy. Czat tylko rozmawia i nie wykonuje akcji domowych.

Ollama i model nadal działają wyłącznie na komputerze Windows. Backend korzysta z
`OLLAMA_BASE_URL` i `OLLAMA_MODEL` ustawianych ręcznie w serwerowym `.env.local`.
Nie dodano żadnej usługi AI do Compose ani zależności do pobierania modeli.
Katalog person i dotychczasowe bezstanowe API pozostają dostępne.

Po dostarczeniu plików na serwer, w katalogu projektu (istniejący PostgreSQL musi działać):

```sh
docker compose config --quiet
docker compose build api
docker compose run --rm --no-deps api npm run migrate:deploy
docker compose up -d --no-deps --force-recreate api
docker compose config --services
```

Migracja `20261222120000_add_ai_chat_conversations` dodaje `AiChatConversation`,
`AiChatMessage`, enum ról, indeksy i kafelek aplikacji. Nie usuwa istniejących danych.
Start API generuje nowego klienta Prisma. Nie resetuj bazy i nie usuwaj wolumenów.
Po wdrożeniu otwórz `http://<ADRES_SERWERA>:3000/ai-chat`; Swagger jest pod `/api/docs`.
Pełne komendy testu API i opis obsługi błędów są w [instrukcji czatu](docs/ai-chat.md).

Dla dostępu do mikrofonu z telefonu przygotowano opcjonalne HTTPS:
**`https://192.168.1.20:8443/ai-chat`**. Osobny `docker-compose.https.yml` uruchamia tylko Caddy;
HTTP na porcie 3000 i Apache na porcie 80 pozostają dostępne. Wymaga ręcznego uruchomienia
oraz zaufania lokalnemu CA na telefonie. Nie zmieniaj `.env` ani `.env.local` — adres LAN
przekazuje się zmienną powłoki. Dokładne komendy i kontrola wolnych portów są w
[instrukcji HTTPS](docs/HTTPS_LAN.md). Nie potrzeba migracji bazy ani żadnej nowej usługi AI.

Przycisk **Nagraj** w czacie używa MediaRecorder i pozwala zatrzymać lub anulować nagranie.
Tekst z lokalnego STT jest wstawiany do edycji przed ręcznym wysłaniem. Limit UI to 55 s,
STT sprawdza twardy limit 60 s, a plik może mieć do 5 MiB. Backend tylko przekazuje audio
przez LAN do osobnej usługi Windows, używając `STT_BASE_URL` i `STT_API_TOKEN`.
Instalacja PC jest w [pc-services/stt/README.md](pc-services/stt/README.md), a wdrożenie samego
backendu w [docs/STT_LAN.md](docs/STT_LAN.md). STT i modele nie są dodawane do Compose serwera.

## Testy

### Analiza auta

W widoku samochodu wybierz **Analiza auta**. Strona od razu pokazuje cztery wykresy
od pierwszego tankowania do dziś, bez formularza filtrów. Paliwo jest wybierane
automatycznie według liczby tankowań. Pasek „Home / 🚗 Car Log / Analiza auta” pozwala
wrócić do tego samego samochodu. Opisy obliczeń i tabele są schowane pod „Szczegóły i dane”.

Wykresy korzystają z lokalnie serwowanego Chart.js 4.5.1 (licencja MIT), bez CDN.
Gotowy plik i licencja są zapisane w [public/vendor](public/vendor/), aby starszy
wolumen `node_modules` na serwerze nie powodował błędu 404/MIME przy ładowaniu wykresów.
Przy aktualizacji Chart.js należy też zaktualizować tę kopię z paczki npm.
Biblioteka jest izolowana w [rendererze](public/js/modules/chart-renderer.js).
[Dokumentacja integracji Chart.js](https://www.chartjs.org/docs/latest/getting-started/integration.html)
opisuje użyty wariant skryptu UMD. Spalanie jest szacunkowe, ponieważ dane nie zawierają
informacji o tankowaniu do pełna. Plus na wykresie porównania oznacza mniejsze spalanie.

Jedno żądanie analityczne pobiera wszystkie wykresy. Backend przechowuje wynik do 5 minut
(do 100 wpisów / 20 MiB), a zapis tankowania unieważnia cache auta. Zwykła strona auta,
zapis paliwa, zmiana rozmiaru wykresu i otwarcie tabeli nie pobierają analizy.
Cache jest lokalny dla jednej instancji API; aktualizacja bazy poza API może być widoczna
po upływie TTL. Nie potrzeba migracji danych ani skryptu przeliczającego historię.

Na serwerze standardowo `bash scripts/deploy.sh`. Lokalnie bez sprzętu Zigbee wystarczy
`docker compose up -d api postgres`; nie uruchamia to Zigbee2MQTT ani pozostałych usług.
Po zmianie zależności, jeśli lokalny wolumen `node_modules` jest starszy, wykonaj
`docker compose exec api npm ci`, następnie `docker compose restart api`.
Nie usuwaj wolumenów bazy w celu aktualizacji biblioteki.

Testy frontendu (bez przeglądarki, na atrapach DOM) są w
[tests/public/js/modules](tests/public/js/modules/). Testy ręczne z przykładowym API
nie zastępują odbioru rzeczywistego serwera i bazy. Szczegóły w
[planie](docs/PLAN_WYKRESY_I_ANALIZA_AUTA.md).

### Uruchamianie testów

Testy korzystają z `node:test` i `ts-node`. Po zainstalowaniu zależności uruchom
z katalogu projektu wszystkie testy (również w podkatalogach):

```bash
npm test
```

W PowerShell, jeśli polityka blokuje `npm.ps1`, użyj `npm.cmd test`.
Na serwerze, po deployu, w działającym kontenerze:

```bash
docker compose exec api npm test
```

Pojedynczy plik, np. testy jednostkowe przypomnień:

```bash
node -r ts-node/register --test tests/modules/reminders/domain/Reminder.test.cjs
```

Ten sam plik w kontenerze:

```bash
docker compose exec api node -r ts-node/register --test tests/modules/reminders/domain/Reminder.test.cjs
```

Obecne testy nie łączą się z bazą ani siecią; nie wymagają migracji. Testy
[Reminder](tests/modules/reminders/domain/Reminder.test.cjs) sprawdzają samą domenę,
a [ServiceController](tests/modules/car/interface/ServiceController.test.cjs) współpracę
kontrolera z use case'ami na atrapach repozytoriów.

Katalog [tests](tests/) odwzorowuje strukturę [src](src/), np.
[src/modules/reminders/domain/Reminder.ts](src/modules/reminders/domain/Reminder.ts)
→ [tests/modules/reminders/domain/Reminder.test.cjs](tests/modules/reminders/domain/Reminder.test.cjs).
To konwencja projektu, nie wymóg Node. Pliki nazywamy `NazwaKlasy.test.cjs`.
Nowe testy zapisujemy w sekcjach `//Given` (dane), `//When` (wywołanie),
`//Then` (asercje, także oczekiwane wyjątki).

### Deploy i migracje

Po wdrożeniu przypomnień wykonaj standardowo:

```bash
bash scripts/deploy.sh
docker compose exec api npm test
```

Migracja automatycznie przenosi stare ustawienia oleju do przypomnień, gdy istnieje
zapisana wymiana i poprawny interwał. Zachowuje historię serwisów. Import pomija auta
bez wymiany, z niepoprawnymi danymi lub istniejącym aktywnym przypomnieniem kilometrowym.
Po deployu przejrzyj sekcję „Przypomnienia” każdego auta i ustaw brakujące terminy ręcznie.
Importowane przypomnienia nie odnawiają się automatycznie; nieaktywne auta dostają wpisy archiwalne.
Historia migracji Prisma zapobiega ponownemu importowi przy następnym deployu.
Kolejna migracja zamienia dawną flagę wymiany oleju na etykietę `OIL_CHANGE`, usuwa
flagę i tymczasową tabelę raportu importu. Nie usuwa przypomnień ani wizyt.
Dotychczasowy skrypt raportu został usunięty; nie trzeba go uruchamiać.

### Etykiety serwisu

Wpis może mieć jedną etykietę lub żadnej: wymiana oleju, filtry, akumulator, przegląd,
naprawa. Etykieta opisuje wizytę i nie tworzy ani nie odnawia przypomnień.
Formularz pobiera opcje z `GET /api/cars/service-labels`.
Aby dodać kolejną, rozszerz enum `ServiceLabel` w [schemacie](prisma/schema.prisma),
listę [SERVICE_LABELS](src/modules/car/domain/value-object/ServiceLabel.ts), nazwy w
[ServiceLabelOptions](src/modules/car/interface/dto/ServiceLabelOptions.ts) oraz OpenAPI;
przygotuj migrację enumu. Frontend wyświetli nową opcję bez dopisywania własnej mapy.

[scripts/deploy.sh](scripts/deploy.sh) wykonuje `npm run migrate:deploy` przed
uruchomieniem kontenerów. Standardowy deploy stosuje więc oczekujące migracje;
dodatkowy [skrypt migracji przypomnień](scripts/migrate-reminders.sh) nie jest wtedy
potrzebny. Samo `docker compose up -d` nie wykonuje migracji. Deploy nie uruchamia
testów automatycznie — uruchom je osobno powyższą komendą.

---

## 🧩 Architektura backendu

Backend jest podzielony modułowo, inspirowany Clean / Hexagonal Architecture,
ale bez dogmatów.

### Struktura modułu (przykład: `commentary`)

modules/
└─ commentary/
├─ application/ # use cases (logika aplikacyjna)
├─ domain/ # interfejsy, kontrakty, encje
├─ infrastructure/ # Prisma / DB
├─ interface/ # kontrolery HTTP (Express)


### Zasady
- Controller → tylko HTTP (req / res)
- UseCase → logika biznesowa
- Repository (interface) → kontrakt
- RepositoryPrisma → implementacja DB
- Composition Root → `index.ts` (ręczne składanie zależności)

Brak frameworków DI – wszystko jawnie.

---
