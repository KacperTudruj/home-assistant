# HTTPS czatu w sieci lokalnej

Adres czatu po ręcznym uruchomieniu konfiguracji:

- **HTTPS z telefonu:** `https://192.168.1.20:8443/ai-chat`
- Dotychczasowy HTTP: `http://192.168.1.20:3000/ai-chat`

HTTPS jest przygotowaniem do przyszłego mikrofonu w Chrome na Androidzie. Samo dodanie
HTTPS nie dodaje nagrywania, rozpoznawania mowy ani usług AI. `getUserMedia()` wymaga
bezpiecznego kontekstu i osobnej zgody na mikrofon
([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)).

## Zajęte porty i wybór rozwiązania

W przekazanym odczycie `ss -ltnp` i `docker ps` z serwera `Gigabyte-home-assistent`:

| Usługa | Port TCP hosta |
| --- | --- |
| Apache, poza Compose projektu | 80 |
| API Home Assistant | 3000 |
| Nextcloud | 8080 |
| MQTT | 1883, 9001 |
| PostgreSQL | 5432 |
| Zigbee2MQTT | 8099 |
| go2rtc, sieć hosta | 1984, 8554, 8555 |
| Inna strona, poza Compose projektu | 8088 |
| Open WebUI, poza Compose projektu | 4000 |
| Istniejący proces Ollama, poza Compose projektu | 11434 |

TCP 443 i 8443 nie miały listenerów w tym odczycie. Przed uruchomieniem sprawdź stan
ponownie — konfiguracja repozytorium nie wykrywa usług dodanych później.

Opcjonalny `docker-compose.https.yml` dodaje wyłącznie Caddy. Nasłuch hosta to tylko
`192.168.1.20:8443/TCP`; adres podaje się zmienną powłoki `LAN_HTTPS_IP`.
Nie zajmuje portów 80/443 hosta ani UDP. Caddy kończy TLS i przekazuje żądania do `api:3000`
w istniejącej sieci Compose. Przekazywana jest cała aplikacja, również CSS, JS i `/api/...`,
więc czat zachowuje jeden origin i istniejące Basic Auth. Backend nadal sam komunikuje
się z Ollamą przez LAN. Proxy nie otrzymuje plików `.env` ani sekretów backendu.
`default_sni` wskazuje certyfikat adresu LAN także wtedy, gdy klient łączący się po IP
nie wysyła SNI, a Docker przekazuje połączenie na inny adres kontenera
([Caddy: default_sni](https://caddyserver.com/docs/caddyfile/options#default-sni)).

Nie zmieniono bazowego `docker-compose.yml`, skryptu deployu ani konfiguracji Apache.
Zwykły `docker compose up` nie włącza HTTPS, bo dodatkowy plik trzeba wskazać jawnie.
Uruchomienie opisane poniżej dotyczy tylko proxy, bez przebudowy API i bez migracji bazy.
Istniejąca Ollama i Open WebUI z odczytu serwera nie są dodawane ani zmieniane przez te pliki.

Jeśli masz już utrzymywane reverse proxy i zaufany certyfikat, najmniejszą zmianą może
być dodanie w nim osobnego listenera lub hosta kierującego na API. Wtedy nie uruchamiaj
drugiego proxy z tego pliku. Zachowaj istniejące vhosty Apache na porcie 80; nie zastępuj
ich globalnym przekierowaniem. Przy proxy działającym na hoście upstream to
`http://127.0.0.1:3000`; w innym kontenerze potrzebna jest wspólna sieć Docker lub osiągalny
adres serwera (jego `127.0.0.1` wskazuje ten inny kontener). Certyfikat musi obejmować
adres/nazwę używaną przez telefon. Przekazuj nagłówek `Authorization`, całą aplikację
i pozwól na co najmniej 75 sekund oczekiwania na odpowiedź czatu.

## Uruchomienie przez użytkownika na serwerze

Poniższe komendy są do ręcznego wykonania w katalogu `~/server/home-assistant`, po dostarczeniu
plików. Zakładają już działającą usługę `api` w tym samym projekcie Compose. Jeżeli używasz
własnej nazwy projektu (`-p` / `COMPOSE_PROJECT_NAME`), zachowaj tę samą nazwę również tutaj.

Najpierw odczyt stanu, bez zmian:

```sh
sudo ss -ltnp
docker ps --format '{{.Names}} | {{.Ports}}'
docker compose ps api
ip -br -4 addr show
```

Potwierdź, że serwer ma adres `192.168.1.20` i TCP 8443 jest wolny. Jeśli port został zajęty,
wybierz inny wolny port, np. 9443 po sprawdzeniu go w `ss`, i zastąp wartość poniżej.
Nie zatrzymuj cudzej usługi, aby zwolnić port. W razie zmiany IP zarezerwuj stały adres
w DHCP/routerze i używaj nowej wartości zarówno w zmiennej, jak i w adresie na telefonie.

```sh
# Zmienne wyłącznie tej powłoki; nie zapisują nic do .env ani .env.local.
export LAN_HTTPS_IP=192.168.1.20
export LAN_HTTPS_PORT=8443

# Sprawdza pliki Compose bez wypisywania wartości z konfiguracji backendu.
docker compose -f docker-compose.yml -f docker-compose.https.yml config --quiet

# Waliduje Caddyfile, bez publikowania portów i bez uruchamiania innych usług.
docker compose -f docker-compose.yml -f docker-compose.https.yml run --rm --no-deps \
  --entrypoint caddy lan-https validate --config /etc/caddy/Caddyfile --adapter caddyfile

# Uruchamia tylko dodatkowe proxy. Nie odtwarza API ani bazy.
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --no-deps lan-https

docker compose -f docker-compose.yml -f docker-compose.https.yml ps lan-https
docker compose -f docker-compose.yml -f docker-compose.https.yml logs --tail=50 lan-https
```

Zmienne należy ustawić ponownie w nowej sesji SSH przed użyciem dodatkowego pliku.
Jeżeli masz firewall, port TCP 8443 musi być dostępny dla telefonu w LAN. Mapowanie Dockera
wiąże port wyłącznie z podanym adresem LAN; nie konfiguruj przekierowania portu na routerze
do Internetu. Zależnie od konfiguracji Docker reguły publikowanych portów mogą wymagać
osobnej obsługi w firewallu hosta — ta zmiana nie modyfikuje zapory.

## Certyfikat lokalny i eksport CA

`tls internal` zleca Caddy utworzenie lokalnego CA i certyfikatu dla podanego IP.
Odnowienia certyfikatu serwera są automatyczne. Dane CA, w tym klucze prywatne, pozostają
w nazwanym wolumenie `lan_https_data`. Nie usuwaj tego wolumenu przy aktualizacji proxy;
nowe CA wymagałoby ponownego zaufania na telefonie. `skip_install_trust` oznacza, że Caddy
nie próbuje instalować CA w systemowym magazynie zaufania
([Caddy: Local HTTPS](https://caddyserver.com/docs/automatic-https#local-https)).

Po starcie proxy wyeksportuj **tylko publiczny certyfikat CA**, poza repozytorium:

```sh
docker compose -f docker-compose.yml -f docker-compose.https.yml cp \
  lan-https:/data/caddy/pki/authorities/local/root.crt \
  /tmp/tudruj-home-assistant-ca.crt

# Jeśli OpenSSL jest dostępny: szczegóły i odcisk do porównania na telefonie.
openssl x509 -in /tmp/tudruj-home-assistant-ca.crt \
  -noout -subject -issuer -fingerprint -sha256

# Sprawdza TLS i nazwę/IP certyfikatu. Bez logowania oczekiwane HTTP 401.
curl --cacert /tmp/tudruj-home-assistant-ca.crt -I \
  "https://${LAN_HTTPS_IP}:${LAN_HTTPS_PORT}/ai-chat"

# Po uwierzytelnieniu oczekiwane HTTP 200; curl zapyta o hasło.
curl --fail-with-body --cacert /tmp/tudruj-home-assistant-ca.crt \
  --user '<BASIC_AUTH_USER>' \
  "https://${LAN_HTTPS_IP}:${LAN_HTTPS_PORT}/api/ai-chat/personas"
```

Instalujesz `root.crt`, a nie certyfikat serwera ani plik `.key`. Nie kopiuj katalogu CA,
kluczy prywatnych ani całego wolumenu na telefon. Lokalnemu CA należy ufać wyłącznie na
własnych urządzeniach — umożliwia zaufanie certyfikatom podpisanym jego kluczem.

Przenieś publiczny `.crt` na zaufany komputer przez SSH, a potem kablem USB do folderu
**Download/Pobrane** telefonu. Przykład w PowerShell na komputerze (nie na serwerze):

```powershell
scp guzik@192.168.1.20:/tmp/tudruj-home-assistant-ca.crt "$env:USERPROFILE\Downloads\tudruj-home-assistant-ca.crt"
```

Użyj tego samego, wcześniej zweryfikowanego połączenia SSH co do zarządzania serwerem.
Nie pobieraj innego CA z przypadkowej strony o podobnej nazwie.

## Samsung S23+ i Chrome: zaufanie krok po kroku

Nazwy menu zależą od zainstalowanej wersji One UI i języka. Na S23+ użyj ustawień telefonu,
nie okna ostrzeżenia w Chrome:

1. Upewnij się, że plik `tudruj-home-assistant-ca.crt` jest w pamięci telefonu i że używasz
   profilu osobistego, w którym działa Chrome. Telefon musi mieć ustawioną blokadę ekranu,
   np. PIN.
2. Otwórz **Ustawienia → Bezpieczeństwo/Zabezpieczenia i prywatność → Więcej/Inne ustawienia
   zabezpieczeń → Zainstaluj z pamięci urządzenia → Certyfikat CA**. W angielskim menu:
   **Security and privacy → More security settings → Install from device storage → CA certificate**.
   Jeśli nazwy są inne, wyszukaj w ustawieniach „certyfikat” lub „Install from device storage”.
3. Przeczytaj systemowe ostrzeżenie o zaufaniu CA. Potwierdź instalację własnego CA i podaj
   PIN/blokadę ekranu, jeśli telefon tego wymaga. Wybierz plik z **Pobrane/Downloads**.
   Wybierz typ **CA**, a nie **Wi-Fi** ani **VPN i aplikacje**. Prawidłowy import CA nie
   wymaga klucza prywatnego ani hasła do pliku PFX/P12.
4. W **Więcej/Inne ustawienia zabezpieczeń → Wyświetl certyfikaty zabezpieczeń → Użytkownik**
   sprawdź wpis **Caddy Local Authority**. Porównaj szczegóły/odcisk certyfikatu z eksportem
   na serwerze. W razie odmowy instalacji przez politykę firmową/Knox potrzebny jest
   administrator urządzenia.
5. Zamknij całkowicie Chrome i uruchom go ponownie. W Chrome na Androidzie lokalne zaufanie
   jest pobierane z magazynu platformy dla połączeń TCP; nie trzeba osobno importować CA
   przez desktopowe menu „Zarządzaj certyfikatami”. Konfiguracja Caddy używa HTTP/1.1 i HTTP/2
   przez TCP, bez HTTP/3/QUIC.
6. W Chrome otwórz dokładnie **`https://192.168.1.20:8443/ai-chat`**. Zaloguj się istniejącym
   `BASIC_AUTH_USER` i `BASIC_AUTH_PASSWORD`. Nowy origin HTTPS może wymagać ponownego
   logowania; historia rozmów nadal pochodzi z tej samej bazy.

Źródła: [Samsung: lokalne CA](https://docs.samsungknox.com/dev/knox-sdk/features/mdm-providers/security/trust-anchors/),
[Android: instalowanie certyfikatów](https://support.google.com/pixelphone/answer/2844832?hl=en),
[Chromium: lokalne zaufanie i magazyny platformy](https://chromium.googlesource.com/chromium/src/+show/refs/heads/lkgr/net/data/ssl/chrome_root_store/faq.md).

Nie wystarczy zaakceptować błędu certyfikatu w przeglądarce. Nie wyłączaj weryfikacji
certyfikatów ani zabezpieczeń Chrome i nie używaj flag traktujących HTTP jako bezpieczne.
Jeśli pojawia się ostrzeżenie, sprawdź poprawność CA, adres IP w URL i datę/godzinę telefonu.

## Sprawdzenie z telefonu

1. Połącz S23+ z tą samą siecią LAN/Wi-Fi. Sieć gościnna z izolacją klientów może blokować serwer.
2. Otwórz powyższy adres HTTPS. Przy ikonie informacji/ustawień obok adresu Chrome powinien
   pokazać bezpieczne połączenie, bez błędu CA i bez błędu zgodności nazwy/IP certyfikatu.
3. Sprawdź listę istniejących rozmów i otwieranie historii. Odśwież stronę; rozmowy powinny
   pozostać. Wszystkie żądania JS i API korzystają z tego samego origin HTTPS.
4. Osobno otwórz `http://192.168.1.20:3000/ai-chat`: ten adres nadal działa, ale korzystaj
   z HTTPS, gdy potrzebny będzie mikrofon.

Opcjonalnie, przez [zdalne DevTools Chrome dla Androida](https://developer.chrome.com/docs/devtools/remote-debugging),
wybierz kartę czatu telefonu i sprawdź w konsoli:

```js
window.isSecureContext                              // true
typeof navigator.mediaDevices?.getUserMedia          // "function"
```

To sprawdza gotowość przeglądarki, bez uruchamiania mikrofonu. W tej wersji czatu nie ma
jeszcze nagrywania ani przycisku mikrofonu, więc strona nie prosi o zgodę na nagrywanie.
Po dodaniu tej funkcji Chrome musi mieć pozwolenie Androida na mikrofon, a konkretny origin
HTTPS — zgodę użytkownika w Chrome. Ustawienia: **Chrome → ⋮ → Ustawienia → Ustawienia
witryn → Mikrofon** oraz **Android → Ustawienia → Aplikacje → Chrome → Uprawnienia → Mikrofon**
([Google Chrome Help](https://support.google.com/chrome/answer/2693767?co=GENIE.Platform%3DAndroid&hl=en)).

## Utrzymanie i wyłączenie samego HTTPS

Zwykły deploy backendu nie musi odtwarzać proxy. Odnowienia certyfikatu odbywają się w tle.
Po zmianie `Caddyfile` zrestartuj wyłącznie `lan-https`; po zmianie IP lub portu odtwórz
wyłącznie tę usługę z nowymi zmiennymi:

```sh
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --no-deps --force-recreate lan-https
```

Aby wyłączyć HTTPS i pozostawić dotychczasowe HTTP oraz bazę:

```sh
docker compose -f docker-compose.yml -f docker-compose.https.yml stop lan-https
```

Nie usuwaj wolumenów. Przy trwałym usunięciu lokalnego CA usuń również jego zaufanie na
telefonie przez szczegóły certyfikatu w zakładce **Użytkownik**, bez czyszczenia wszystkich
certyfikatów urządzenia. Pliki `.env` i `.env.local` nie wymagają zmian.
