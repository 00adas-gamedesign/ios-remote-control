const relayInput = document.querySelector("#relay-url");
const startButton = document.querySelector("#start-button");
const stopButton = document.querySelector("#stop-button");
const pairing = document.querySelector("#pairing");
const codeLabel = document.querySelector("#pairing-code");
const countdownLabel = document.querySelector("#countdown");
const status = document.querySelector("#status");

let stream;
let peer;
let socket;
let pairingTimer;
let sessionTimer;
let pendingCandidates = [];
let stopping = false;

relayInput.value = localStorage.getItem("relay-url") ?? "";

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
  stopButton.classList.add("hidden");
  startButton.disabled = false;
  relayInput.disabled = false;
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
    setStatus("Screen chosen. Creating a one-time code…");
  }, { once: true });

  socket.addEventListener("message", (event) => {
    void handleRelayMessage(event).catch((error) => {
      console.error("WebRTC signaling failed:", error);
      stopSharing("Could not establish the video connection.", false);
    });
  });

  socket.addEventListener("error", () => {
    stopSharing("Could not connect to the relay. Check the secure relay address.", false);
  });
  socket.addEventListener("close", () => {
    if (socket) stopSharing("The relay connection ended.", false);
  });
}

async function handleRelayMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      stopSharing("The relay sent an invalid response.", false);
      return;
    }
    if (message.type === "registered") {
      codeLabel.textContent = message.code;
      pairing.classList.remove("hidden");
      stopButton.classList.remove("hidden");
      setStatus("Waiting for one viewer. Capture is local until the pairing code is used.");
      const expiresAt = message.expiresAt;
      const updateCountdown = () => {
        const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        countdownLabel.textContent = `Code expires in ${remaining} seconds.`;
        if (remaining === 0) stopSharing("The pairing code expired. Start again to share a new screen.");
      };
      updateCountdown();
      pairingTimer = setInterval(updateCountdown, 1000);
      return;
    }
    if (message.type === "viewer-joined") {
      clearInterval(pairingTimer);
      pairingTimer = undefined;
      codeLabel.textContent = "CONNECTED";
      countdownLabel.textContent = "One viewer connected. This session ends in 2 hours or when you stop sharing.";
      peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pendingCandidates = [];
      for (const track of stream.getTracks()) peer.addTrack(track, stream);
      peer.addEventListener("icecandidate", ({ candidate }) => {
        if (candidate) sendSignal("ice", candidate);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (["failed", "disconnected", "closed"].includes(peer?.connectionState)) {
          stopSharing("The viewer disconnected. Start again to share a new screen.", false);
        }
      });
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      sendSignal("offer", peer.localDescription);
      sessionTimer = setTimeout(() => stopSharing("The two-hour sharing limit was reached."), 2 * 60 * 60 * 1000);
      setStatus("Screen sharing is active with one viewer. You can stop it at any time.");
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
      stopSharing("The viewer or relay ended the session.", false);
      return;
    }
    if (message.type === "error") {
      const reason = message.reason === "rate-limited"
        ? "Too many pairing attempts. Wait a minute before trying again."
        : "The relay rejected the pairing request.";
      stopSharing(reason, false);
    }
}

startButton.addEventListener("click", async () => {
  let relayUrl;
  try {
    relayUrl = new URL(relayInput.value.trim());
    if (relayUrl.protocol !== "wss:") throw new Error("Enter a secure wss:// relay address.");
  } catch (error) {
    setStatus(error.message || "Enter a valid secure wss:// relay address.");
    return;
  }
  startButton.disabled = true;
  relayInput.disabled = true;
  setStatus("Choose a screen or window in the Windows screen picker. Nothing is shared until you choose.");
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 15, max: 30 } },
      audio: false
    });
  } catch (error) {
    startButton.disabled = false;
    relayInput.disabled = false;
    setStatus(error.name === "NotAllowedError" ? "Screen sharing was canceled; nothing was shared." : `Screen sharing could not start: ${error.message}`);
    return;
  }
  for (const track of stream.getTracks()) {
    track.addEventListener("ended", () => stopSharing("Screen sharing stopped from the Windows screen-sharing indicator."), { once: true });
  }
  localStorage.setItem("relay-url", relayUrl.toString().replace(/\/$/, ""));
  connectToRelay(relayUrl.toString());
});

stopButton.addEventListener("click", () => stopSharing("You stopped sharing the screen."));
window.addEventListener("beforeunload", () => stopSharing("The host window closed."));
