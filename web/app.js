const relayInput = document.querySelector("#relay-url");
const codeInput = document.querySelector("#pairing-code");
const connectButton = document.querySelector("#connect-button");
const disconnectButton = document.querySelector("#disconnect-button");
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

function sendSignal(type, payload) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, payload }));
}

function connect() {
  let relayUrl;
  try {
    relayUrl = new URL(relayInput.value.trim());
    if (relayUrl.protocol !== "wss:") throw new Error("Use a secure wss:// relay address.");
  } catch (error) {
    setStatus(error.message || "Enter a valid secure wss:// relay address.");
    return;
  }

  const code = codeInput.value.trim().toUpperCase();
  if (!/^[A-F0-9]{20}$/.test(code)) {
    setStatus("The pairing code must contain 20 hexadecimal characters.");
    return;
  }

  localStorage.setItem("relay-url", relayUrl.toString().replace(/\/$/, ""));
  connectButton.disabled = true;
  relayInput.disabled = true;
  codeInput.disabled = true;
  setStatus("Connecting securely to the relay…");
  socket = new WebSocket(relayUrl);

  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "join", code }));
    setStatus("Checking the one-time pairing code…");
  }, { once: true });

  socket.addEventListener("message", (event) => {
    void handleRelayMessage(event).catch((error) => {
      console.error("WebRTC signaling failed:", error);
      closeSession("Could not establish the video connection.", false);
    });
  });

  socket.addEventListener("close", () => {
    if (socket) closeSession("Disconnected from the relay.", false);
  });
  socket.addEventListener("error", () => {
    closeSession("Could not reach the relay. Check the address and network.", false);
  });
}

async function handleRelayMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      closeSession("The relay sent an invalid message.", false);
      return;
    }

    if (message.type === "paired") {
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pendingCandidates = [];
      peer.addTransceiver("video", { direction: "recvonly" });
      peer.addEventListener("track", (trackEvent) => {
        video.srcObject = trackEvent.streams[0];
        viewer.classList.remove("hidden");
        setStatus("Connected. This session is view-only.");
        video.play().catch(() => setStatus("Tap the video to start playback."));
      });
      peer.addEventListener("icecandidate", ({ candidate }) => {
        if (candidate) sendSignal("ice", candidate);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (["failed", "disconnected", "closed"].includes(peer?.connectionState)) {
          closeSession("The screen-sharing connection ended.", false);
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
      closeSession("The Windows host ended the sharing session.", false);
      return;
    }
    if (message.type === "error") {
      closeSession(message.reason === "invalid-or-expired-code"
        ? "That pairing code is invalid, expired, or already used."
        : "The relay rejected the connection.", false);
    }
}

connectButton.addEventListener("click", connect);
disconnectButton.addEventListener("click", () => closeSession("You ended the viewing session."));
window.addEventListener("pagehide", () => closeSession("Viewing ended when the page closed."));
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed:", error));
}
