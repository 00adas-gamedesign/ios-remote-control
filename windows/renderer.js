const relayInput = document.querySelector("#relay-url");
const viewerInput = document.querySelector("#viewer-url");
const settings = document.querySelector("#hosted-settings");
const lanPanel = document.querySelector("#lan-panel");
const localServerStatus = document.querySelector("#local-server-status");
const localAddressSelect = document.querySelector("#local-address");
const lanModeButton = document.querySelector("#mode-lan");
const hostedModeButton = document.querySelector("#mode-hosted");
const startButton = document.querySelector("#start-button");
const stopButton = document.querySelector("#stop-button");
const checkRequirementsButton = document.querySelector("#check-requirements");
const pairing = document.querySelector("#pairing");
const codeLabel = document.querySelector("#pairing-code");
const countdownLabel = document.querySelector("#countdown");
const copyCodeButton = document.querySelector("#copy-code");
const inviteQr = document.querySelector("#invite-qr");
const inviteQrImage = document.querySelector("#invite-qr-image");
const status = document.querySelector("#status");
const minimizeWindowButton = document.querySelector("#minimize-window");
const maximizeWindowButton = document.querySelector("#maximize-window");
const closeWindowButton = document.querySelector("#close-window");

const DEFAULT_VIEWER_URL = "https://00adas-gamedesign.github.io/ios-remote-control/";
let stream;
let peer;
let socket;
let connectionMode = localStorage.getItem("connection-mode") ?? "lan";
let localHostInfo;
let activeRelayUrl;
let activeViewerUrl;
let pairingTimer;
let sessionTimer;
let pendingCandidates = [];
let stopping = false;

relayInput.value = localStorage.getItem("hosting-relay-url") ?? localStorage.getItem("relay-url") ?? "";
viewerInput.value = localStorage.getItem("viewer-url") ?? DEFAULT_VIEWER_URL;
settings.open = !relayInput.value;

function setStatus(message) {
  status.textContent = message;
}

function clearTimers() {
  clearInterval(pairingTimer);
  clearTimeout(sessionTimer);
  pairingTimer = undefined;
  sessionTimer = undefined;
}

function stopSharing(message, notify = true) {
  if (stopping) return;
  stopping = true;
  clearTimers();
  if (notify && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "end" }));
  peer?.close();
  peer = undefined;
  pendingCandidates = [];
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
  socket?.close();
  socket = undefined;
  pairing.classList.add("hidden");
  inviteQr.classList.add("hidden");
  inviteQrImage.removeAttribute("src");
  stopButton.classList.add("hidden");
  startButton.disabled = false;
  lanModeButton.disabled = false;
  hostedModeButton.disabled = false;
  relayInput.disabled = false;
  viewerInput.disabled = false;
  checkRequirementsButton.disabled = false;
  setStatus(message);
  stopping = false;
}

function sendSignal(type, payload) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, payload }));
}

function connectToRelay(relayUrl) {
  socket = new WebSocket(relayUrl);
  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "register" }));
    setStatus("Ekran wybrany. Tworzenie jednorazowego kodu…");
  }, { once: true });

  socket.addEventListener("message", (event) => {
    void handleRelayMessage(event).catch((error) => {
      console.error("WebRTC signaling failed:", error);
      stopSharing("Nie udało się nawiązać połączenia wideo.", false);
    });
  });

  socket.addEventListener("error", () => {
    stopSharing("Nie udało się połączyć z serwerem. Sprawdź jego adres.", false);
  });
  socket.addEventListener("close", () => {
    if (socket) stopSharing("Połączenie z serwerem zostało zakończone.", false);
  });
}

function updateLocalAddresses() {
  const selectedAddress = localAddressSelect.value;
  if (!localHostInfo || !selectedAddress) return;
  activeRelayUrl = `ws://${selectedAddress}:${localHostInfo.port}/`;
  activeViewerUrl = `http://${selectedAddress}:${localHostInfo.port}/`;
  localStorage.setItem("lan-address", selectedAddress);
  localServerStatus.textContent = `Działa w sieci lokalnej: ${activeViewerUrl}`;
  if (codeLabel.textContent && !inviteQr.classList.contains("hidden")) {
    void updateInviteQr(codeLabel.textContent);
  }
}

async function updateInviteQr(code) {
  const inviteUrl = new URL(activeViewerUrl);
  inviteUrl.hash = new URLSearchParams({ relay: activeRelayUrl, code }).toString();
  inviteQrImage.src = await window.screenView.generateInviteQr(inviteUrl.toString());
  inviteQr.classList.remove("hidden");
}

async function prepareLocalNetwork() {
  startButton.disabled = true;
  localServerStatus.textContent = "Uruchamiam serwer lokalny…";
  try {
    localHostInfo = await window.screenView.startLocalHost();
    if (!localHostInfo.addresses.length) {
      await window.screenView.stopLocalHost();
      localHostInfo = undefined;
      throw new Error("Nie znaleziono prywatnego adresu IPv4. Połącz komputer z siecią Wi-Fi.");
    }

    localAddressSelect.replaceChildren();
    for (const entry of localHostInfo.addresses) {
      const option = document.createElement("option");
      option.value = entry.address;
      option.textContent = `${entry.name} — ${entry.address}`;
      localAddressSelect.append(option);
    }
    const savedAddress = localStorage.getItem("lan-address");
    if (savedAddress && localHostInfo.addresses.some((entry) => entry.address === savedAddress)) {
      localAddressSelect.value = savedAddress;
    }
    localAddressSelect.disabled = localHostInfo.addresses.length < 2;
    updateLocalAddresses();
    startButton.disabled = false;
    setStatus("Serwer lokalny gotowy. iPhone musi być w tej samej sieci Wi-Fi.");
  } catch (error) {
    localServerStatus.textContent = error.message || "Nie udało się uruchomić serwera lokalnego.";
    setStatus("Sprawdź połączenie Wi-Fi i zaporę systemu Windows.");
  }
}

async function setConnectionMode(mode) {
  lanModeButton.disabled = true;
  hostedModeButton.disabled = true;
  connectionMode = mode;
  localStorage.setItem("connection-mode", mode);
  const isLan = mode === "lan";
  lanModeButton.classList.toggle("active", isLan);
  lanModeButton.setAttribute("aria-pressed", String(isLan));
  hostedModeButton.classList.toggle("active", !isLan);
  hostedModeButton.setAttribute("aria-pressed", String(!isLan));
  lanPanel.classList.toggle("hidden", !isLan);
  settings.classList.toggle("hidden", isLan);
  checkRequirementsButton.classList.toggle("hidden", isLan);

  try {
    if (isLan) {
      await prepareLocalNetwork();
      return;
    }

    startButton.disabled = false;
    settings.open = !relayInput.value || !viewerInput.value;
    setStatus(relayInput.value
      ? "Hosting zapamiętany. Naciśnij START, aby rozpocząć udostępnianie."
      : "Wpisz adresy swojego hostingu w ustawieniach połączenia.");
    if (localHostInfo) {
      await window.screenView.stopLocalHost();
      localHostInfo = undefined;
    }
  } catch (error) {
    console.error("Could not switch connection mode:", error);
    setStatus(error.message || "Nie udało się zmienić trybu połączenia.");
  } finally {
    lanModeButton.disabled = false;
    hostedModeButton.disabled = false;
  }
}

async function handleRelayMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      stopSharing("Serwer wysłał nieprawidłową odpowiedź.", false);
      return;
    }
    if (message.type === "registered") {
      codeLabel.textContent = message.code;
      pairing.classList.remove("hidden");
      stopButton.classList.remove("hidden");
      setStatus("Oczekiwanie na jednego odbiorcę. Obraz pozostaje lokalny, dopóki ktoś nie użyje kodu.");
      try {
        await updateInviteQr(message.code);
      } catch (error) {
        console.error("Could not generate the iPhone invite QR:", error);
        setStatus("Nie udało się utworzyć QR. Możesz połączyć iPhone’a, wpisując wyświetlony kod ręcznie.");
      }
      const expiresAt = message.expiresAt;
      const updateCountdown = () => {
        const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        countdownLabel.textContent = `Kod wygaśnie za ${remaining} s. Połącz tylko z zaufanym urządzeniem.`;
        if (remaining === 0) stopSharing("Kod wygasł. Wybierz ekran ponownie, aby rozpocząć nową sesję.");
      };
      updateCountdown();
      pairingTimer = setInterval(updateCountdown, 1000);
      return;
    }
    if (message.type === "viewer-joined") {
      clearInterval(pairingTimer);
      pairingTimer = undefined;
      codeLabel.textContent = "CONNECTED";
      inviteQr.classList.add("hidden");
      inviteQrImage.removeAttribute("src");
      countdownLabel.textContent = "Połączono jedno urządzenie · sesja zakończy się za 2 godziny lub po zatrzymaniu.";
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pendingCandidates = [];
      for (const track of stream.getTracks()) peer.addTrack(track, stream);
      peer.addEventListener("icecandidate", ({ candidate }) => {
        if (candidate) sendSignal("ice", candidate);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (["failed", "disconnected", "closed"].includes(peer?.connectionState)) {
          stopSharing("Odbiorca się rozłączył. Wybierz ekran ponownie, aby rozpocząć nową sesję.", false);
        }
      });
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      sendSignal("offer", peer.localDescription);
      sessionTimer = setTimeout(() => stopSharing("Osiągnięto dwugodzinny limit udostępniania."), 2 * 60 * 60 * 1000);
      setStatus("Ekran jest udostępniany jednej osobie. Możesz zatrzymać transmisję w dowolnej chwili.");
      return;
    }
    if (message.type === "answer" && peer) {
      await peer.setRemoteDescription(message.payload);
      for (const candidate of pendingCandidates) await peer.addIceCandidate(candidate);
      pendingCandidates = [];
      return;
    }
    if (message.type === "ice" && peer && message.payload) {
      if (peer.remoteDescription) await peer.addIceCandidate(message.payload);
      else pendingCandidates.push(message.payload);
      return;
    }
    if (message.type === "ended") {
      stopSharing("Odbiorca lub serwer zakończył sesję.", false);
      return;
    }
    if (message.type === "error") {
      const reason = message.reason === "rate-limited"
        ? "Zbyt wiele prób parowania. Odczekaj minutę i spróbuj ponownie."
        : "Serwer odrzucił próbę parowania.";
      stopSharing(reason, false);
    }
}

startButton.addEventListener("click", async () => {
  let relayUrl;
  let viewerUrl;
  if (connectionMode === "lan") {
    if (!localHostInfo || !localAddressSelect.value) {
      setStatus("Serwer lokalny nie jest gotowy. Sprawdź połączenie Wi-Fi i zaporę systemu Windows.");
      return;
    }
    updateLocalAddresses();
    relayUrl = new URL(activeRelayUrl);
    viewerUrl = new URL(activeViewerUrl);
  } else {
    try {
      const relayAddress = relayInput.value.trim();
      const viewerAddress = viewerInput.value.trim();
      if (!relayAddress) throw new Error("Wpisz adres serwera WSS w Ustawieniach połączenia.");
      if (!viewerAddress) throw new Error("Wpisz adres strony HTTPS dla iPhone’a.");
      relayUrl = new URL(relayAddress);
      if (relayUrl.protocol !== "wss:") throw new Error("Wpisz bezpieczny adres serwera rozpoczynający się od wss://.");
      viewerUrl = new URL(viewerAddress);
      if (viewerUrl.protocol !== "https:" || viewerUrl.username || viewerUrl.password) {
        throw new Error("Link aplikacji na iPhonie musi używać HTTPS.");
      }
    } catch (error) {
      setStatus(error.message || "Wpisz poprawny adres bezpiecznego serwera.");
      settings.open = true;
      if (!relayInput.value.trim()) relayInput.focus();
      else viewerInput.focus();
      return;
    }
    localStorage.setItem("hosting-relay-url", relayUrl.toString().replace(/\/$/, ""));
    localStorage.setItem("viewer-url", viewerUrl.toString());
  }
  activeRelayUrl = relayUrl.toString();
  activeViewerUrl = viewerUrl.toString();
  startButton.disabled = true;
  lanModeButton.disabled = true;
  hostedModeButton.disabled = true;
  relayInput.disabled = true;
  viewerInput.disabled = true;
  setStatus("Wybierz ekran lub okno w systemowym oknie Windows. Udostępnianie zacznie się dopiero po Twojej zgodzie.");
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 15, max: 30 } },
      audio: false
    });
  } catch (error) {
    startButton.disabled = false;
    lanModeButton.disabled = false;
    hostedModeButton.disabled = false;
    relayInput.disabled = false;
    viewerInput.disabled = false;
    setStatus(error.name === "NotAllowedError" ? "Anulowano wybór. Żaden ekran nie został udostępniony." : `Nie udało się udostępnić ekranu: ${error.message}`);
    return;
  }
  for (const track of stream.getTracks()) {
    track.addEventListener("ended", () => stopSharing("Udostępnianie zatrzymano z systemowego wskaźnika Windows."), { once: true });
  }
  connectToRelay(connectionMode === "lan"
    ? `ws://127.0.0.1:${localHostInfo.port}/`
    : activeRelayUrl);
});

checkRequirementsButton.addEventListener("click", async () => {
  let relayUrl;
  let viewerUrl;
  try {
    const relayAddress = relayInput.value.trim();
    const viewerAddress = viewerInput.value.trim();
    if (!relayAddress || !viewerAddress) throw new Error("Uzupełnij adres serwera WSS i adres aplikacji HTTPS.");
    relayUrl = new URL(relayAddress);
    viewerUrl = new URL(viewerAddress);
    if (relayUrl.protocol !== "wss:" || viewerUrl.protocol !== "https:") {
      throw new Error("Wymagany jest bezpieczny serwer WSS oraz adres aplikacji HTTPS.");
    }
  } catch (error) {
    settings.open = true;
    setStatus(error.message || "Uzupełnij adresy serwera i aplikacji.");
    return;
  }

  checkRequirementsButton.disabled = true;
  setStatus("Sprawdzanie połączenia z serwerem…");
  const probe = new WebSocket(relayUrl.toString());
  const timeout = setTimeout(() => probe.close(), 8000);
  probe.addEventListener("open", () => {
    clearTimeout(timeout);
    probe.close();
    setStatus("Serwer WSS odpowiada. Program ma wbudowane wymagane środowisko; osobna instalacja Node.js nie jest potrzebna.");
    checkRequirementsButton.disabled = false;
  }, { once: true });
  probe.addEventListener("error", () => {
    clearTimeout(timeout);
    setStatus("Nie można połączyć się z serwerem WSS. Sprawdź adres, certyfikat TLS i połączenie internetowe.");
    checkRequirementsButton.disabled = false;
  }, { once: true });
  probe.addEventListener("close", () => {
    clearTimeout(timeout);
    if (checkRequirementsButton.disabled) {
      setStatus("Serwer WSS nie odpowiedział. Sprawdź adres i połączenie internetowe.");
      checkRequirementsButton.disabled = false;
    }
  }, { once: true });
});

lanModeButton.addEventListener("click", () => { void setConnectionMode("lan"); });
hostedModeButton.addEventListener("click", () => { void setConnectionMode("hosted"); });
localAddressSelect.addEventListener("change", updateLocalAddresses);
void setConnectionMode(connectionMode === "hosted" ? "hosted" : "lan");

copyCodeButton.addEventListener("click", async () => {
  const code = codeLabel.textContent;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
    } else {
      const field = document.createElement("textarea");
      field.value = code;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Clipboard copy was not available.");
    }
    copyCodeButton.textContent = "Skopiowano ✓";
    setTimeout(() => { copyCodeButton.textContent = "Kopiuj kod"; }, 1800);
  } catch (error) {
    console.error("Could not copy the pairing code:", error);
    setStatus("Nie udało się skopiować kodu. Zaznacz go i skopiuj ręcznie.");
  }
});

stopButton.addEventListener("click", () => stopSharing("Udostępnianie ekranu zostało zatrzymane."));
window.addEventListener("beforeunload", () => stopSharing("Zamknięto okno aplikacji."));

minimizeWindowButton.addEventListener("click", () => { void window.screenView.minimizeWindow(); });
maximizeWindowButton.addEventListener("click", async () => {
  const maximized = await window.screenView.toggleMaximizeWindow();
  maximizeWindowButton.textContent = maximized ? "❐" : "□";
  maximizeWindowButton.setAttribute("aria-label", maximized ? "Przywróć" : "Maksymalizuj");
  maximizeWindowButton.title = maximized ? "Przywróć" : "Maksymalizuj";
});
closeWindowButton.addEventListener("click", () => { void window.screenView.closeWindow(); });
document.querySelector(".window-titlebar").addEventListener("dblclick", (event) => {
  if (event.target.closest("button")) return;
  maximizeWindowButton.click();
});
