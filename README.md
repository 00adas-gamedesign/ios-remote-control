<p align="center">
  <img src="https://raw.githubusercontent.com/00adas-gamedesign/ios-remote-control/main/web/icon.svg" width="88" alt="Screen View icon">
  <br>
  <strong>SCREEN VIEW</strong>
  <br>
  <em>Private, consent-first screen sharing · Windows to iPhone · view only</em>
</p>

<p align="center">
  <a href="https://github.com/00adas-gamedesign/ios-remote-control/releases/tag/v0.1.2">
    <img src="https://img.shields.io/badge/Download-Beta%20Pre--release%200.1.2-8198ed?style=for-the-badge&logo=windows&logoColor=white" alt="Download Beta Pre-release 0.1.2">
  </a>
</p>

<p align="center"><a href="#english">English</a> · <a href="#polski">Polski</a></p>

---

## English

Screen View lets a Windows user share a chosen screen or window with an iPhone. The host approves every capture in the native Windows picker and can stop sharing at any time. The iPhone is a **live viewer only**: no remote keyboard or mouse, shell, file access, or PC-control endpoints.

### Get started

1. Download **Screen-View-Beta-0.1.2-Setup.exe** from the [Beta Pre-release 0.1.2](https://github.com/00adas-gamedesign/ios-remote-control/releases/tag/v0.1.2) page and install it.
2. Connect the PC and iPhone to the same trusted Wi-Fi network. Allow Screen View through Windows Firewall on private networks.
3. In the Windows app, choose **Local network**, select the correct network address, press **START**, and approve a screen or window in the Windows picker.
4. Scan the QR code with the iPhone camera. The responsive viewer opens in Safari and joins with the one-time pairing code. You can also enter the server address and code manually.
5. Stop the session from either device, or close the app. The pairing code expires after three minutes and accepts one viewer.

The Windows app opens at **1920 × 1080** when the display work area permits; it adapts to smaller displays. The iPhone viewer supports a responsive live preview and fullscreen playback.

### Connection options

- **Local network:** no hosted relay required; Windows serves the viewer and pairing relay on the local network.
- **Your own hosting:** use a public HTTPS viewer and WSS signaling server. The `server/` relay can be deployed separately behind a TLS reverse proxy. This repository does not provide a hosted relay or TURN service.

### Privacy and security

- Screen capture starts only after the Windows user selects and approves a source. The host can terminate sharing at any time.
- **LAN signaling is unencrypted:** local HTTP/WebSocket carries the pairing code and signaling data in plaintext and could be observed by other devices on that Wi-Fi. Use only a trusted private network; do not use LAN mode on public Wi-Fi.
- **WebRTC encrypts the media stream** (DTLS-SRTP). The relay exchanges signaling but does not receive the screen video.
- Hosted mode requires HTTPS and WSS. A STUN provider can learn the devices' public IP addresses; it does not receive the video.
- The Windows installer is **unsigned**. Windows may show a SmartScreen warning; verify that the installer came from this project's GitHub release before running it.

### Build from source

Requires Node.js 22.12+ and npm on Windows. The installer bundles Electron; end users do not need to install Node.js.

```powershell
npm ci
npm test
npm run check
npm run start:windows
npm run build:windows
```

The NSIS installer is written to `windows/dist/`. The `web/` directory contains the iPhone PWA, `windows/` the consent-based sharing host, and `server/` the optional hosted signaling relay.

---

## Polski

Screen View pozwala użytkownikowi Windows udostępnić wybrany ekran lub okno na iPhonie. Gospodarz zatwierdza każde przechwytywanie w systemowym oknie Windows i może w dowolnej chwili zakończyć udostępnianie. iPhone służy **wyłącznie do podglądu na żywo** — aplikacja nie umożliwia zdalnego sterowania myszą ani klawiaturą, dostępu do plików, powłoki ani innych funkcji sterowania komputerem.

### Uruchomienie

1. Pobierz **Screen-View-Beta-0.1.2-Setup.exe** ze strony [Beta Pre-release 0.1.2](https://github.com/00adas-gamedesign/ios-remote-control/releases/tag/v0.1.2) i zainstaluj aplikację.
2. Połącz komputer i iPhone’a z tą samą zaufaną siecią Wi-Fi. Zezwól aplikacji na komunikację w prywatnych sieciach w Zaporze Windows.
3. W aplikacji Windows wybierz **Sieć lokalna**, właściwy adres sieci, naciśnij **START**, a następnie zatwierdź ekran lub okno w systemowym oknie Windows.
4. Zeskanuj kod QR aparatem iPhone’a. Responsywny podgląd otworzy się w Safari i połączy przy użyciu jednorazowego kodu. Adres serwera i kod można też wpisać ręcznie.
5. Zakończ sesję na dowolnym urządzeniu albo zamknij aplikację. Kod parowania wygasa po trzech minutach i może połączyć jednego odbiorcę.

Aplikacja Windows otwiera okno w rozdzielczości **1920 × 1080**, jeśli pozwala na to obszar roboczy ekranu; przy mniejszym ekranie dopasowuje jego rozmiar. Podgląd na iPhonie jest responsywny i obsługuje tryb pełnoekranowy.

### Sposoby połączenia

- **Sieć lokalna:** nie wymaga zewnętrznego przekaźnika; Windows udostępnia stronę podglądu i przekaźnik parowania w sieci lokalnej.
- **Własny hosting:** wymaga publicznej strony HTTPS i serwera sygnalizacyjnego WSS. Przekaźnik z katalogu `server/` można wdrożyć osobno za odwrotnym proxy TLS. Repozytorium nie zawiera gotowej usługi przekaźnika ani serwera TURN.

### Prywatność i bezpieczeństwo

- Przechwytywanie ekranu rozpoczyna się dopiero po wybraniu i zatwierdzeniu źródła przez użytkownika Windows. Gospodarz może zakończyć transmisję w każdej chwili.
- **Sygnalizacja LAN nie jest szyfrowana:** lokalny HTTP/WebSocket przesyła kod parowania i dane sygnalizacyjne jawnym tekstem; inne urządzenia w tej samej sieci Wi-Fi mogą je przechwycić. Korzystaj wyłącznie z zaufanej sieci prywatnej — nie używaj trybu LAN w publicznym Wi-Fi.
- **Strumień multimediów WebRTC jest szyfrowany** (DTLS-SRTP). Przekaźnik wymienia sygnalizację, ale nie otrzymuje obrazu ekranu.
- Własny hosting wymaga HTTPS i WSS. Dostawca STUN może poznać publiczne adresy IP urządzeń, ale nie otrzymuje obrazu.
- Instalator Windows jest **niepodpisany**. Windows może wyświetlić ostrzeżenie SmartScreen; przed uruchomieniem sprawdź, czy instalator pochodzi z wydania tego projektu w GitHub.

### Budowanie ze źródeł

Wymagany jest Node.js 22.12+ i npm na Windows. Instalator zawiera Electron — użytkownik końcowy nie musi instalować Node.js.

```powershell
npm ci
npm test
npm run check
npm run start:windows
npm run build:windows
```

Instalator NSIS powstaje w `windows/dist/`. Katalog `web/` zawiera PWA dla iPhone’a, `windows/` aplikację gospodarza wymagającą zgody, a `server/` opcjonalny przekaźnik sygnalizacyjny do własnego hostingu.
