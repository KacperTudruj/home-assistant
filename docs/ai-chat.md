# Czat AI przez Ollamę w LAN

Adres przez przygotowane lokalne HTTPS: **`https://192.168.1.20:8443/ai-chat`**.
Dotychczasowy HTTP pozostaje dostępny pod `http://192.168.1.20:3000/ai-chat`.
HTTPS uruchamia się osobno; instrukcja sprawdzenia portów, uruchomienia proxy i zaufania
certyfikatowi na Samsungu S23+ jest w [HTTPS w LAN](HTTPS_LAN.md).
Czat obsługuje dyktowanie przez MediaRecorder i lokalne STT na Windows PC. Rozpoznany
tekst można poprawić przed wysłaniem. Osobna instalacja PC i konfiguracja backendu:
[STT w LAN](STT_LAN.md).

W komunikacji z AI backend jest wyłącznie klientem HTTP. Ollama i wybrany model działają na osobnym komputerze
z Windows. Serwer nie instaluje, nie pobiera ani nie uruchamia modeli, Ollamy, Whispera czy TTS.
Nie dodano usług, obrazów, wolumenów ani zależności AI do Dockera lub package.json.

## Architektura

- `src/modules/ai-chat/domain`: kontrakty dostawcy czatu i katalogu person, typy wiadomości i błędów.
- `application/SendChatMessageUseCase.ts`: walidacja, wybór persony, budowanie promptu i historii.
- `application/ChatConversationUseCases.ts`: tworzenie rozmów, historia z bazy i zapisywanie wiadomości.
- `domain/ChatConversationRepository.ts` i `infrastructure/ChatConversationRepositoryPrisma.ts`: kontrakt i zapis w istniejącym PostgreSQL przez Prisma.
- `infrastructure/personas`: osobne definicje person z nazwą, opisem i promptem.
- `infrastructure/StaticPersonaCatalog.ts`: katalog; nową personę należy dodać do jego listy.
- `infrastructure/OllamaChatProvider.ts`: wyłącznie `POST /api/chat` do skonfigurowanej Ollamy.
- `interface`: kontroler, trasy i OpenAPI. Zależności są składane ręcznie w `src/index.ts`.

Strona `/ai-chat` korzysta z Vanilla JS, HTML i wspólnych tokenów CSS. Na telefonie przycisk
„Rozmowy” przełącza historię na listę. Dostępny jest wybór persony przy tworzeniu rozmowy,
opcjonalna nazwa, wysyłanie wiadomości oraz usuwanie rozmowy po potwierdzeniu.
Persona pozostaje stała w danej rozmowie. Po odświeżeniu historia jest pobierana z bazy;
przeglądarka pamięta lokalnie tylko identyfikator ostatniej rozmowy, a nie jej historię.
Pełna treść odpowiedzi jest przechowywana w PostgreSQL. Nie ma powiązań z modułami urządzeń
ani wykonywania narzędzi. Każda persona otrzymuje wspólną
instrukcję, że tylko rozmawia i nie może twierdzić, że wykonała akcję. Nie ma technicznej możliwości
wykonania akcji; zgodność każdej wypowiedzi z instrukcją zależy jednak od wybranego modelu.

Istniejące Basic Auth nie rozróżnia kont: wszystkie zalogowane urządzenia korzystają ze
wspólnej listy rozmów. Nie dodano logowania ani nowych haseł. Strona i API są chronione
obecnym middleware, a przeglądarka używa względnych adresów tego samego serwera.

## Zapis, kontekst i błędy

Modele `AiChatConversation` i `AiChatMessage` przechowują rozmowę, personę oraz wiadomości
z rolą i datą. Rosnący identyfikator wiadomości zapewnia stabilną kolejność także wtedy,
gdy daty są identyczne. Usunięcie rozmowy usuwa jej wiadomości przez klucz obcy z kaskadą.

Wiadomość użytkownika jest zapisywana **przed** zapytaniem do Ollamy. Odpowiedź asystenta
jest zapisywana po sukcesie. Błąd modelu nie usuwa historii ani nowej wiadomości użytkownika;
błąd API zawiera wtedy `userMessageSaved: true`. Interfejs odświeża historię po błędzie
i informuje o zachowanym wpisie. Nie generuje fikcyjnej odpowiedzi i nie ponawia wysyłania
automatycznie. Po awarii procesu lub utracie połączenia odśwież historię przed ponowieniem;
API nie zapewnia idempotencji ponowionych żądań. Nie ma osobnej funkcji ponawiania odpowiedzi
na ostatnią wiadomość; można wysłać kolejną wiadomość w tej samej rozmowie.

Backend pobiera z bazy najwyżej 20 ostatnich wpisów. Do modelu trafia ich ostatni fragment
w limicie 16000 znaków łącznie z nową wiadomością, bez promptu systemowego. Każdy historyczny
wpis kontekstu jest skracany do pierwszych 4000 znaków; gdy kolejny starszy wpis nie mieści
się w limicie, dalsze starsze wpisy są pomijane. Pełny tekst w bazie pozostaje bez zmian.
Klient nowego API przesyła tylko `message`, bez `history` i bez persony.

W bazie jest krótkotrwała blokada równoległego wysyłania lub usuwania tej samej rozmowy.
Nie utrzymujemy transakcji podczas oczekiwania na HTTP. Blokada wygasa po 2 minutach po
awarii procesu; zwykle jest zdejmowana od razu po odpowiedzi lub błędzie. Równoległe żądanie
zwraca 409 bez dopisania drugiej wiadomości. Oddzielne rozmowy nie blokują się nawzajem.

## Konfiguracja

W istniejącym serwerowym `.env.local` ustaw ręcznie:

```dotenv
OLLAMA_BASE_URL=http://<ADRES_LAN_KOMPUTERA_WINDOWS>:11434
OLLAMA_MODEL=<DOKLADNA_NAZWA_MODELU_Z_OLLAMA_LIST>
```

Zastąp placeholdery prawdziwymi wartościami. Bez `/api/chat` w adresie bazowym. Model musi już
być zainstalowany na Windows. Zachowaj pozostałe ustawienia istniejącej konfiguracji.
Nie zapisuj sekretów w Git.

Adres ma być osiągalny z kontenera API; `localhost` wskazywałby sam kontener. Moduł nie ma
domyślnego adresu ani modelu. Brak lub błąd konfiguracji wyłącza tylko żądania czatu (503),
bez blokowania startu reszty aplikacji. Katalog person działa także bez Ollamy.

Na komputerze Windows Ollama musi nasłuchiwać na interfejsie LAN. Ustaw zmienną użytkownika
`OLLAMA_HOST` na `0.0.0.0:11434`, zamknij Ollamę z zasobnika i uruchom ją ponownie.
W zaporze Windows dopuść port TCP 11434 z adresu serwera w sieci prywatnej.
Nie udostępniaj portu do Internetu. Przeglądarka korzysta tylko z backendu; CORS Ollamy nie
wymaga zmian. Zobacz [konfigurację Ollamy na Windows](https://docs.ollama.com/faq#setting-environment-variables-on-windows).

## Wdrożenie na serwerze

Po ręcznym dostarczeniu plików projektu i uzupełnieniu `.env.local`, w katalogu projektu
(powłoka sh/bash na serwerze z Docker Compose):

```sh
# Sprawdza składnię konfiguracji bez wypisywania jej wartości.
docker compose config --quiet

# Zakłada, że istniejący PostgreSQL i pozostałe usługi już działają.
docker compose build api

# Stosuje oczekujące migracje Prisma; bez resetu i usuwania istniejących danych.
docker compose run --rm --no-deps api npm run migrate:deploy

# Odtwarza tylko API. npm start generuje klienta Prisma z nowego schematu.
docker compose up -d --no-deps --force-recreate api

# Test połączenia z Ollamą bezpośrednio z kontenera, bez generowania odpowiedzi.
docker compose exec -T api node -e 'const u = new URL(process.env.OLLAMA_BASE_URL.replace(/\/$/, "") + "/api/tags"); fetch(u, {signal: AbortSignal.timeout(5000)}).then(r => {if (!r.ok) throw new Error("HTTP " + r.status); console.log("Ollama dostepna");}).catch(() => {console.error("Brak polaczenia z Ollama"); process.exitCode = 1;})'

# Potwierdzenie listy usług (brak usługi Ollama/modelu).
docker compose config --services
```

`docker-compose.yml` już ładuje `.env` i `.env.local` przez `env_file`; nie wymaga zmian.
Migracja `20261222120000_add_ai_chat_conversations` dodaje enum ról, dwie tabele, indeksy,
klucz obcy oraz kafelek „Czat AI” w istniejącym katalogu aplikacji. Nie zmienia starych tabel
modułów ani ich danych (poza dodaniem tego kafelka do `App`). Nie potrzeba przebudowy innych usług.
Nie uruchamiaj `docker:rebuild`
ani `docker compose down -v`, ponieważ usuwają wolumeny.

Test API na serwerze (curl poprosi o hasło istniejącego Basic Auth):

```sh
curl --fail-with-body --user '<BASIC_AUTH_USER>' \
  http://127.0.0.1:3000/api/ai-chat/personas

curl --fail-with-body --max-time 70 --user '<BASIC_AUTH_USER>' \
  -H 'Content-Type: application/json' \
  --data '{"personaId":"ziomek","title":"Pierwsza rozmowa"}' \
  http://127.0.0.1:3000/api/ai-chat/conversations

# Wstaw id rozmowy zwrócone przez powyższe żądanie.
curl --fail-with-body --max-time 70 --user '<BASIC_AUTH_USER>' \
  -H 'Content-Type: application/json' \
  --data '{"message":"Siema, jak leci?"}' \
  'http://127.0.0.1:3000/api/ai-chat/conversations/<ID_ROZMOWY>/messages'
```

W ostatnim URL zastąp `<ID_ROZMOWY>` przed uruchomieniem komendy. W przeglądarce otwórz
`http://<ADRES_SERWERA>:3000/ai-chat` albo kafelek „Czat AI” na stronie głównej.
Użyj istniejących `BASIC_AUTH_USER` i `BASIC_AUTH_PASSWORD`. Test odbioru: utwórz dwie rozmowy,
wyślij wiadomości, odśwież stronę, przełącz rozmowy i sprawdź zachowaną historię.
Wyłącz Ollamę, wyślij wiadomość i sprawdź, że wpis użytkownika nadal jest w bazie po odświeżeniu.

## API

Dokumentacja interaktywna: `/api/docs`, tag **AI Chat**. Wszystkie endpointy używają istniejącego
Basic Auth aplikacji.

- `GET /api/ai-chat/personas`: lista `{id, name, description}` bez promptów systemowych.
- `GET /api/ai-chat/conversations`: lista rozmów od ostatnio aktywnej.
- `POST /api/ai-chat/conversations`: `{personaId, title?}` → 201 z utworzoną rozmową.
- `GET /api/ai-chat/conversations/:id/messages`: `{conversation, messages}` z pełną historią w kolejności wysłania.
- `POST /api/ai-chat/conversations/:id/messages`: `{message}` → 201 z `{userMessage, assistantMessage}`.
- `DELETE /api/ai-chat/conversations/:id`: 204 po usunięciu rozmowy i jej wiadomości.
- Rozmowa: `{id, title, personaId, createdAt, updatedAt}`; wiadomość: `{id, conversationId, role, content, createdAt}`.
- Wiadomość i każdy wpis historii: niepusty tekst do 4000 znaków; razem do 16000 znaków
  w kontekście modelu po usunięciu skrajnych białych znaków. Pełna odpowiedź asystenta w bazie
  może być dłuższa. Identyfikator persony: do 64 znaków. Nazwa rozmowy: do 120 znaków.
- Pola spoza schematu oraz role `system`, `developer` i `tool` są odrzucane.
  Klient nie ustala modelu, adresu, promptu ani narzędzi.
- Timeout całego żądania do Ollamy: 60 sekund, bez automatycznych ponowień, przekierowań
  i streamingu. Maksymalnie 1 MiB odpowiedzi. Proxy z otoczenia jest pomijane dla ruchu LAN.

Dotychczasowe `POST /api/ai-chat` nadal działa jako **bezstanowy** endpoint:
`{personaId, message, history?}` → `{personaId, message: {role: "assistant", content: "..."}}`.
Nie zapisuje rozmów i nie jest używany przez nową stronę. Przykład tylko dla starego API:

```json
{
  "personaId": "ziomek",
  "message": "A jaki masz pomysł na wieczór?",
  "history": [
    {"role": "user", "content": "Siema!"},
    {"role": "assistant", "content": "Siema, co słychać?"}
  ]
}
```

Błędy modułu mają postać `{error: "czytelny komunikat", code: "..."}`:

| HTTP | Kod | Znaczenie |
| --- | --- | --- |
| 400 | INVALID | Niepoprawne dane lub przekroczenie limitów rozmowy |
| 404 | PERSONA_NOT_FOUND | Nieznana persona |
| 404 | CONVERSATION_NOT_FOUND | Nieznana rozmowa |
| 409 | CONVERSATION_BUSY | Rozmowa jest obecnie przetwarzana |
| 500 | INTERNAL_ERROR | Błąd obsługi rozmowy lub bazy; odśwież historię |
| 502 | UPSTREAM_ERROR | Błąd Ollamy, brak modelu, niepoprawna lub zbyt duża odpowiedź |
| 503 | NOT_CONFIGURED | Brak lub niepoprawna konfiguracja adresu/modelu |
| 503 | UNAVAILABLE | Wyłączony komputer, odmowa połączenia, błąd DNS/sieci |
| 504 | TIMEOUT | Brak odpowiedzi w ciągu 60 sekund |

Błędny JSON i body powyżej 100 KB obsługuje wspólny parser Express; błędy uwierzytelnienia
obsługuje istniejący middleware. Treści błędów dostawcy nie są przekazywane klientowi.
Kontrakt dostawcy: [Ollama Chat API](https://docs.ollama.com/api/chat).

## Walidacja lokalna

```sh
npx --no-install tsc --noEmit
npx --no-install prisma validate
node -r ts-node/register --test tests/modules/ai-chat/application/*.test.cjs tests/modules/ai-chat/infrastructure/*.test.cjs tests/modules/ai-chat/interface/*.test.cjs tests/public/js/modules/ai-chat.test.cjs
```

Przed sprawdzeniem TypeScript po zmianie schematu wykonaj `npm run prisma:generate`.
Testy używają atrap repozytorium i DOM oraz lokalnych serwerów HTTP, bez rzeczywistej bazy,
Ollamy, modeli, Dockera i połączeń z LAN. Nie zastępują odbioru migracji na PostgreSQL
i testu z rzeczywistym modelem po wdrożeniu.
