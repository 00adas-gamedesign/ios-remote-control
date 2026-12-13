# iOS Remote Control — Screen View

Udostępniaj ekran Windows na iPhonie **wyłącznie do podglądu**. Komputer wybiera ekran w natywnym oknie Windows; iPhone nie może sterować myszą ani klawiaturą. Gospodarz może zatrzymać każdą sesję.

## Tryb lokalny — bez hostingu i kont

Tryb lokalny działa bezpośrednio w prywatnej sieci Wi-Fi. Windows udostępnia jednocześnie stronę podglądu i przekaźnik parowania, więc nie trzeba wdrażać serwera w chmurze.

1. Zbuduj instalator ze źródeł według sekcji [Rozwój i budowanie](#rozwój-i-budowanie).
2. Połącz komputer i iPhone’a z tą samą, zaufaną siecią Wi-Fi.
3. Otwórz aplikację Windows. W trybie **Sieć lokalna** wybierz adres Wi-Fi, kliknij **START**, a potem wybierz i zatwierdź ekran lub okno w systemowym oknie Windows.
4. Zeskanuj kod QR wyświetlony w aplikacji Windows. Otworzy on stronę podglądu w Safari i automatycznie połączy się z jednorazowym kodem sesji. Możesz też wpisać adres i kod ręcznie.
5. Zatrzymaj sesję przyciskiem Windows albo iPhone’a; zamknięcie którejkolwiek aplikacji również kończy połączenie.

Zezwól aplikacji na komunikację w **sieciach prywatnych** w Zaporze Windows. Tryb lokalny używa HTTP i WebSocket bez TLS: kod parowania oraz sygnalizacja mogą być podsłuchane przez inne urządzenie w Wi-Fi. Strumień obrazu jest przesyłany bezpośrednio przez WebRTC z szyfrowaniem DTLS-SRTP. Korzystaj wyłącznie z zaufanej sieci; nie używaj tego trybu w publicznym Wi-Fi. Strona lokalna działa w Safari, ale HTTP nie pozwala zainstalować jej jako aplikacji PWA na ekranie początkowym.

## Tryb własnego hostingu

Tryb **Mój hosting** jest przeznaczony do połączeń przez Internet. Wymaga publicznej strony PWA pod HTTPS i serwera sygnalizacyjnego za HTTPS/WSS. Wpisz oba adresy w ustawieniach aplikacji Windows. Workflow GitHub Actions publikuje zawartość `web/` w GitHub Pages; witryna Pages jest włączana przez workflow. Serwer przekaźnikowy trzeba wdrożyć oddzielnie. Ten projekt nie zawiera wdrożonego serwera WSS ani usługi TURN.

Serwer z katalogu `server/` nasłuchuje na porcie `8787` (lub `PORT`) i udostępnia `GET /health`. Nie wystawiaj go bezpośrednio do Internetu — umieść go za odwrotnym proxy TLS obsługującym WebSocket Upgrade i użyj adresu `wss://`:

```powershell
npm install
$env:PORT = "8787"
npm run start:server
```

W razie restrykcyjnego NAT-u lub zapory skonfiguruj własny serwer TURN. STUN domyślnie korzysta z `stun.l.google.com:19302`; operator STUN może poznać publiczne adresy IP urządzeń, ale nie otrzymuje obrazu.

## Rozwój i budowanie

Wymagany jest Node.js 20.19+ i npm. Sam instalator Windows zawiera runtime Electron — użytkownik końcowy nie musi instalować Node.js.

```powershell
npm install
npm test
npm run check
npm run start:windows
```

Zbuduj instalator NSIS na Windows:

```powershell
npm run build:windows
```

Gotowy instalator znajduje się w `windows/dist/`. Workflow w `.github/workflows/pages.yml` publikuje PWA po scaleniu zmian `web/` do gałęzi `main`.

## Składniki

- `web/` — responsywna aplikacja webowa/PWA do podglądu na iPhonie.
- `windows/` — aplikacja gospodarza Windows, LAN HTTP/WebSocket, kod QR i konfiguracja instalatora.
- `server/` — przekaźnik parowania oraz sygnalizacji dla własnego hostingu.

Kody parowania mają 80 bitów losowości, są jednorazowe i wygasają po trzech minutach. Przekaźnik przyjmuje jednego odbiorcę, ogranicza liczbę nowych sesji i nie przekazuje obrazu. Sesja kończy się po dwóch godzinach. Aplikacja nie ma logowania, zdalnego sterowania, dostępu do plików ani powłoki systemowej.

## Ograniczenia i prywatność

- Weryfikuj, że odbiorca jest zaufany, zanim wybierzesz ekran do udostępniania.
- Lokalna sygnalizacja nie jest szyfrowana i jest ograniczona do prywatnych adresów IPv4. Urządzenia muszą być w sieci, która pozwala im się komunikować. Wybór tej opcji oznacza akceptację ryzyka podsłuchu kodu i sygnalizacji.
- Użyj HTTPS/WSS dla instalowalnej PWA i połączeń przez Internet.
- Połączenie WebRTC może nie działać za każdą zaporą lub konfiguracją NAT.
- Repozytorium nie dostarcza wdrożonego przekaźnika ani serwera TURN.
- Projekt jest przedpremierowy; instalator Windows jest niepodpisany.
