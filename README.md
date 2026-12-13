# iOS Remote Control — Screen View

Zdalny, **wyłącznie podglądowy** obraz ekranu komputera Windows na iPhonie. Aplikacja na iPhone’a jest instalowaną aplikacją webową PWA, program na Windows — aplikacją Electron. Niewielki serwer WebSocket paruje urządzenia i przekazuje sygnalizację WebRTC; obraz ekranu przesyłany jest bezpośrednio między urządzeniami.

> **Zakres:** iPhone nie może sterować komputerem. Aplikacja nie obsługuje myszy, klawiatury, schowka, przesyłania plików, powłoki systemowej, dostępu bez nadzoru ani działania w tle. Użytkownik Windows rozpoczyna każdą sesję, wybiera ekran lub okno w natywnym oknie wyboru i może w dowolnej chwili zatrzymać udostępnianie.

## Wymagania

- Node.js 20.19 lub nowszy oraz npm.
- Windows 10/11 do uruchomienia aplikacji hosta.
- Aktualna przeglądarka Safari w iOS obsługująca WebRTC. Aby zainstalować aplikację, udostępnij ją przez HTTPS, a następnie wybierz **Udostępnij → Dodaj do ekranu początkowego**.
- Dostępny przez HTTPS/WSS serwer statyczny dla aplikacji i serwer sygnalizacyjny. Połączenie WebRTC zwykle przesyła obraz bezpośrednio między urządzeniami; w sieciach blokujących takie połączenia może być potrzebny serwer TURN.

## Uruchomienie lokalne

W katalogu głównym repozytorium:

```powershell
npm install
npm run test
npm run check
```

W pierwszym terminalu uruchom serwer sygnalizacyjny:

```powershell
$env:PORT = "8787"
npm run start:server
```

Serwer nasłuchuje na porcie `8787` (lub wskazanym przez `PORT`) i udostępnia `GET /health`. Lokalnie używa zwykłego WebSocket; **nie wystawiaj go bezpośrednio do internetu**. Umieść go za odwrotnym proxy TLS obsługującym WebSocket Upgrade i użyj uzyskanego adresu `wss://` w obu aplikacjach. Ten sam adres musi być osiągalny z komputera Windows i iPhone’a.

W kolejnym terminalu uruchom hosta Windows:

```powershell
npm run start:windows
```

Wpisz bezpieczny adres przekaźnika i naciśnij **Choose screen and create code**. Natywne okno Windows pokazuje po jednym ekranie lub oknie naraz; wybierz **Share this source**, aby je zatwierdzić, albo anuluj. Dopiero po zatwierdzeniu aplikacja rejestruje losowy, jednorazowy kod parowania ważny przez trzy minuty. Wpisz ten sam adres przekaźnika i kod w aplikacji na iPhonie. Kod może wykorzystać tylko jeden odbiorca. Gospodarz może zakończyć udostępnianie w dowolnym momencie, a zamknięcie którejkolwiek aplikacji kończy sesję.

Aplikacja na iPhone’a to statyczna zawartość katalogu `web/`. Opublikuj ją na serwerze HTTPS; wdrażanie do GitHub Pages opisuje workflow `.github/workflows/pages.yml`. Przy pierwszym połączeniu wpisz adres `wss://` oraz kod widoczny w aplikacji Windows.

## Instalator Windows

```powershell
npm install
npm run build:windows
```

Instalator NSIS powstanie w `windows/dist/`. Aplikacja nadal wymaga dostępnego, zabezpieczonego TLS serwera sygnalizacyjnego — instalator go nie zawiera ani nie uruchamia.

## Wdrożenie serwera sygnalizacyjnego

Uruchom workspace `server/` w Node.js na hoście obsługującym WebSocket Upgrade; w razie potrzeby ustaw `PORT`. Zakończ TLS na platformie hostingowej lub odwrotnym proxy i podaj aplikacjom adres `wss://`. Serwer nie przechowuje kont: stan parowania jest trzymany w pamięci i znika po restarcie procesu. Wdrożenie powinno wymuszać HTTPS/WSS, w razie potrzeby ograniczać dostęp oraz stosować dodatkowe limity ruchu na brzegu sieci.

Przekaźnik generuje 80-bitowe losowe kody szesnastkowe, dopuszcza jednego odbiorcę, wygasza nieużyte kody po trzech minutach, ogranicza liczbę rejestracji z jednego adresu i kończy sesje po dwóch godzinach. Sygnalizacja dopuszcza tylko SDP wideo i kandydatów ICE; serwer nie przesyła obrazu ani poleceń sterujących. Bezpośrednie połączenie WebRTC może nie działać za restrykcyjnymi zaporami lub NAT-em — w takim środowisku należy skonfigurować własny serwer TURN.

Obie aplikacje domyślnie używają publicznego serwera STUN Google (`stun.l.google.com:19302`) do wykrywania tras sieciowych. Operator STUN może zobaczyć publiczne adresy IP urządzeń, ale nie otrzymuje obrazu ekranu. W środowisku wymagającym własnej infrastruktury zmień konfigurację ICE na własny serwer STUN/TURN.

## Struktura repozytorium

- `web/` — responsywna, instalowalna aplikacja PWA do podglądu na iPhonie.
- `windows/` — host Windows i konfiguracja instalatora NSIS.
- `server/` — serwer jednorazowego parowania i sygnalizacji WebRTC.

## Ograniczenia

- Repozytorium zawiera kod źródłowy i konfigurację budowania, ale nie opublikowany instalator ani wdrożony serwer przekaźnikowy.
- Przed połączeniem iPhone’a należy wdrożyć przekaźnik TLS oraz hosting aplikacji PWA przez HTTPS.
- Projekt nie zawiera serwera TURN i nie gwarantuje połączenia przez każdą zaporę/NAT.
- Dostępność przechwytywania ekranu zależy od Windows, Electron i wybranego ekranu/okna. Użytkownik musi zatwierdzić każdą sesję w oknie wyboru Windows.
- Kody są krótkotrwałe i jednorazowe, ale prototyp nie ma kont użytkowników ani systemu tożsamości urządzeń.
