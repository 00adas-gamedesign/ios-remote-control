const relayInput = document.querySelector("#relay-url");
const codeInput = document.querySelector("#pairing-code");
const connectButton = document.querySelector("#connect-button");
const disconnectButton = document.querySelector("#disconnect-button");
const fullscreenButton = document.querySelector("#fullscreen-button");
const status = document.querySelector("#status");
const viewer = document.querySelector("#viewer");
const video = document.querySelector("#screen");

let socket;
let peer;
let pendingCandidates = [];
let disconnecting = false;

relayInput.value = localStorage.getItem("relay-url") ?? "";

function setStatus(message) {
  status.textContent = message;
}

function closeSession(message, notify = true) {
  if (disconnecting) return;
  disconnecting = true;
  if (document.fullscreenElement === viewer) void document.exitFullscreen();
  if (video.webkitDisplayingFullscreen) video.webkitExitFullscreen();
  if (notify && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "end" }));
  peer?.close();
  peer = undefined;
  pendingCandidates = [];
  socket?.close();
  socket = undefined;
  video.srcObject = null;
  viewer.classList.add("hidden");
  connectButton.disabled = false;
  relayInput.disabled = false;
  codeInput.disabled = false;
  setStatus(message);
  disconnecting = false;
}

function updateFullscreenButton() {
  const isFullscreen = document.fullscreenElement === viewer || video.webkitDisplayingFullscreen === true;
  fullscreenButton.innerHTML = isFullscreen
    ? '⛶ <span>Zamknij pełny ekran</span>'
    : '⛶ <span>Pełny ekran</span>';
  fullscreenButton.setAttribute("aria-label", isFullscreen ? "Zamknij pełny ekran" : "Otwórz podgląd na pełnym ekranie");
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement === viewer) {
      await document.exitFullscreen();
    } else if (video.webkitDisplayingFullscreen) {
      video.webkitExitFullscreen();
    } else if (typeof viewer.requestFullscreen === "function") {
      await viewer.requestFullscreen({ navigationUI: "hide" });
    } else if (typeof video.webkitEnterFullscreen === "function") {
      video.webkitEnterFullscreen();
    } else {
      setStatus("Pełny ekran nie jest obsługiwany w tej przeglądarce.");
    }
  } catch (error) {
    console.error("Could not enter fullscreen:", error);
    setStatus("Nie udało się otworzyć podglądu na pełnym ekranie.");
  }
  updateFullscreenButton();
}

function sendSignal(type, payload) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, payload }));
}

function connect() {
  let relayUrl;
  let sameOriginLanSocket;
  try {
    relayUrl = new URL(relayInput.value.trim());
    sameOriginLanSocket = location.protocol === "http:"
      && relayUrl.protocol === "ws:"
      && relayUrl.hostname === location.hostname
      && relayUrl.port === location.port;
    if (relayUrl.username || relayUrl.password || (relayUrl.protocol !== "wss:" && !sameOriginLanSocket)) {
      throw new Error("Użyj serwera wss:// albo tego samego lokalnego adresu ws:// co strona.");
    }
  } catch (error) {
    setStatus(error.message || "Wpisz poprawny adres serwera wss:// lub adres lokalny z kodu QR.");
    return;
  }

  const code = codeInput.value.trim().toUpperCase();
  if (!/^[A-F0-9]{20}$/.test(code)) {
    setStatus("Kod parowania musi zawierać 20 znaków szesnastkowych.");
    return;
  }

  localStorage.setItem("relay-url", relayUrl.toString().replace(/\/$/, ""));
  connectButton.disabled = true;
  relayInput.disabled = true;
  codeInput.disabled = true;
  setStatus(sameOriginLanSocket
    ? "Łączenie z lokalnym serwerem. Kod i sygnalizacja nie są szyfrowane…"
    : "Łączenie z bezpiecznym serwerem połączenia…");
  socket = new WebSocket(relayUrl);

  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "join", code }));
    setStatus("Sprawdzanie jednorazowego kodu parowania…");
  }, { once: true });

  socket.addEventListener("message", (event) => {
    void handleRelayMessage(event).catch((error) => {
      console.error("WebRTC signaling failed:", error);
      closeSession("Nie udało się nawiązać połączenia wideo.", false);
    });
  });

  socket.addEventListener("close", () => {
    if (socket) closeSession("Rozłączono z serwerem połączenia.", false);
  });
  socket.addEventListener("error", () => {
    closeSession("Nie można połączyć się z serwerem. Sprawdź adres i sieć.", false);
  });
}

async function handleRelayMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      closeSession("Serwer wysłał nieprawidłową wiadomość.", false);
      return;
    }

    if (message.type === "paired") {
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pendingCandidates = [];
      peer.addTransceiver("video", { direction: "recvonly" });
      peer.addEventListener("track", (trackEvent) => {
        video.srcObject = trackEvent.streams[0];
        viewer.classList.remove("hidden");
        setStatus("Połączono. Strumień wideo jest szyfrowany; sesja działa tylko w trybie podglądu.");
        video.play().catch(() => setStatus("Dotknij obrazu, aby rozpocząć odtwarzanie."));
      });
      peer.addEventListener("icecandidate", ({ candidate }) => {
        if (candidate) sendSignal("ice", candidate);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (["failed", "disconnected", "closed"].includes(peer?.connectionState)) {
          closeSession("Połączenie z udostępnionym ekranem zostało zakończone.", false);
        }
      });
      return;
    }
    if (message.type === "offer" && peer) {
      await peer.setRemoteDescription(message.payload);
      for (const candidate of pendingCandidates) await peer.addIceCandidate(candidate);
      pendingCandidates = [];
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      sendSignal("answer", peer.localDescription);
      return;
    }
    if (message.type === "ice" && peer && message.payload) {
      if (peer.remoteDescription) await peer.addIceCandidate(message.payload);
      else pendingCandidates.push(message.payload);
      return;
    }
    if (message.type === "ended") {
      closeSession("Właściciel komputera zakończył sesję.", false);
      return;
    }
    if (message.type === "error") {
      closeSession(message.reason === "invalid-or-expired-code"
        ? "Kod jest nieprawidłowy, wygasł albo został już użyty."
        : "Serwer odrzucił połączenie.", false);
    }
}

connectButton.addEventListener("click", connect);
disconnectButton.addEventListener("click", () => closeSession("Zakończono podgląd ekranu."));
fullscreenButton.addEventListener("click", () => { void toggleFullscreen(); });
document.addEventListener("fullscreenchange", updateFullscreenButton);
video.addEventListener("webkitbeginfullscreen", updateFullscreenButton);
video.addEventListener("webkitendfullscreen", updateFullscreenButton);
window.addEventListener("pagehide", () => closeSession("Podgląd zakończył się po zamknięciu strony."));
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed:", error));
}

const invite = new URLSearchParams(location.hash.slice(1));
const inviteRelay = invite.get("relay");
const inviteCode = invite.get("code");
if (inviteRelay && inviteCode) {
  history.replaceState(null, "", location.pathname + location.search);
  relayInput.value = inviteRelay;
  codeInput.value = inviteCode.toUpperCase();
  setStatus("Zeskanowano kod QR. Łączenie z udostępnionym ekranem…");
  connect();
}
