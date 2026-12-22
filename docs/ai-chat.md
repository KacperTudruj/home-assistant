# Czat AI przez Ollamę w LAN

Backend jest wyłącznie klientem HTTP. Ollama i wybrany model działają na osobnym komputerze
z Windows. Serwer nie instaluje, nie pobiera ani nie uruchamia modeli, Ollamy, Whispera czy TTS.
Nie dodano usług, obrazów, wolumenów ani zależności AI do Dockera lub package.json.

## Architektura

- `src/modules/ai-chat/domain`: kontrakty dostawcy czatu i katalogu person, typy wiadomości i błędów.
- `application/SendChatMessageUseCase.ts`: walidacja, wybór persony, budowanie promptu i historii.
- `infrastructure/personas`: osobne definicje person z nazwą, opisem i promptem.
- `infrastructure/StaticPersonaCatalog.ts`: katalog; nową personę należy dodać do jego listy.
- `infrastructure/OllamaChatProvider.ts`: wyłącznie `POST /api/chat` do skonfigurowanej Ollamy.
- `interface`: kontroler, trasy i OpenAPI. Zależności są składane ręcznie w `src/index.ts`.

Nie ma powiązań z modułami urządzeń, wykonywania narzędzi, zapisu rozmów ani interfejsu graficznego.
Historia jest przesyłana przez klienta przy każdym żądaniu. Każda persona otrzymuje wspólną
instrukcję, że tylko rozmawia i nie może twierdzić, że wykonała akcję. Nie ma technicznej możliwości
wykonania akcji; zgodność każdej wypowiedzi z instrukcją zależy jednak od wybranego modelu.

## Konfiguracja

W istniejącym serwerowym `.env.local` ustaw ręcznie:

```dotenv
OLLAMA_BASE_URL=http://<ADRES_LAN_KOMPUTERA_WINDOWS>:11434
OLLAMA_MODEL=<DOKLADNA_NAZWA_MODELU_Z_OLLAMA_LIST>
```

Zastąp placeholdery prawdziwymi wartościami. Bez `/api/chat` w adresie bazowym. Model musi już
być zainstalowany na Windows. `.env.example` zawiera wyłącznie placeholdery dla tego modułu;
nie zastępuj nim istniejących plików konfiguracji. Nie zapisuj sekretów w Git.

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

# Odtwarza tylko API i ponownie wczytuje env_file. Nie usuwa wolumenów.
# Zakłada, że istniejący PostgreSQL i pozostałe usługi już działają.
docker compose up -d --no-deps --build --force-recreate api

# Test połączenia z Ollamą bezpośrednio z kontenera, bez generowania odpowiedzi.
docker compose exec -T api node -e 'const u = new URL(process.env.OLLAMA_BASE_URL.replace(/\/$/, "") + "/api/tags"); fetch(u, {signal: AbortSignal.timeout(5000)}).then(r => {if (!r.ok) throw new Error("HTTP " + r.status); console.log("Ollama dostepna");}).catch(() => {console.error("Brak polaczenia z Ollama"); process.exitCode = 1;})'

# Potwierdzenie listy usług (brak usługi Ollama/modelu).
docker compose config --services
```

`docker-compose.yml` już ładuje `.env` i `.env.local` przez `env_file`; nie wymaga zmian.
Nie potrzeba migracji bazy ani przebudowy pozostałych usług. Nie uruchamiaj `docker:rebuild`
ani `docker compose down -v`, ponieważ usuwają wolumeny.

Test API na serwerze (curl poprosi o hasło istniejącego Basic Auth):

```sh
curl --fail-with-body --user '<BASIC_AUTH_USER>' \
  http://127.0.0.1:3000/api/ai-chat/personas

curl --fail-with-body --max-time 70 --user '<BASIC_AUTH_USER>' \
  -H 'Content-Type: application/json' \
  --data '{"personaId":"ziomek","message":"Siema, jak leci?","history":[]}' \
  http://127.0.0.1:3000/api/ai-chat
```

## API

Dokumentacja interaktywna: `/api/docs`, tag **AI Chat**. Oba endpointy używają istniejącego
Basic Auth aplikacji.

- `GET /api/ai-chat/personas`: lista `{id, name, description}` bez promptów systemowych.
- `POST /api/ai-chat`: `{personaId, message, history?}`.
- Odpowiedź: `{personaId, message: {role: "assistant", content: "..."}}`.
- Historia: tablica `{role: "user" | "assistant", content: "..."}`, maksymalnie 20 wpisów.
- Wiadomość i każdy wpis historii: niepusty tekst do 4000 znaków; razem do 16000 znaków
  po usunięciu skrajnych białych znaków. Identyfikator persony: do 64 znaków.
- Pola spoza schematu oraz role `system`, `developer` i `tool` są odrzucane.
  Klient nie ustala modelu, adresu, promptu ani narzędzi.
- Timeout całego żądania do Ollamy: 60 sekund, bez automatycznych ponowień, przekierowań
  i streamingu. Maksymalnie 1 MiB odpowiedzi. Proxy z otoczenia jest pomijane dla ruchu LAN.

Przykład kolejnej wiadomości:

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
node -r ts-node/register --test tests/modules/ai-chat/application/SendChatMessageUseCase.test.cjs tests/modules/ai-chat/infrastructure/OllamaChatProvider.test.cjs tests/modules/ai-chat/interface/AiChatRoutes.test.cjs
```

Testy używają atrap i lokalnych serwerów HTTP, bez Ollamy, modeli, Dockera i połączeń z LAN.
