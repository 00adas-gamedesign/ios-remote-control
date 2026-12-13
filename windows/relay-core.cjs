const { randomBytes } = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");

const CODE_TTL_MS = 3 * 60 * 1000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_REGISTRATIONS_PER_MINUTE = 5;
const ALLOWED_SIGNAL_TYPES = new Set(["offer", "answer", "ice", "end"]);

function createRelayServer(server, {
  now = Date.now,
  makeCode = () => randomBytes(10).toString("hex").toUpperCase(),
  verifyClient
} = {}) {
  const sockets = new WebSocketServer({ server, maxPayload: 256 * 1024, verifyClient });
  const rooms = new Map();
  const registrations = new Map();
  const expiryTimer = setInterval(() => expireRooms(), 15_000);
  expiryTimer.unref();

  function send(socket, value) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
  }

  function removeRoom(room, reason) {
    if (rooms.get(room.code) !== room) return;
    rooms.delete(room.code);
    for (const peer of [room.host, room.viewer]) {
      if (peer && peer.readyState === WebSocket.OPEN) {
        send(peer, { type: "ended", reason });
        peer.close(1000, "Session ended");
      }
    }
  }

  function expireRooms() {
    const time = now();
    for (const room of rooms.values()) {
      if (!room.viewer && time >= room.codeExpiresAt) removeRoom(room, "code-expired");
      else if (time >= room.sessionExpiresAt) removeRoom(room, "session-expired");
    }
    for (const [ip, timestamps] of registrations) {
      const recent = timestamps.filter((timestamp) => time - timestamp < 60_000);
      if (recent.length) registrations.set(ip, recent);
      else registrations.delete(ip);
    }
  }

  sockets.on("connection", (socket, request) => {
    socket.isAlive = true;
    socket.on("pong", () => { socket.isAlive = true; });
    const clientIp = request.socket.remoteAddress ?? "unknown";
    let role;
    let room;

    socket.on("message", (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        send(socket, { type: "error", reason: "invalid-message" });
        return;
      }

      if (role === undefined && message.type === "register") {
        const recent = (registrations.get(clientIp) ?? []).filter((timestamp) => now() - timestamp < 60_000);
        if (recent.length >= MAX_REGISTRATIONS_PER_MINUTE) {
          send(socket, { type: "error", reason: "rate-limited" });
          socket.close(1008, "Too many pairing requests");
          return;
        }
        registrations.set(clientIp, [...recent, now()]);
        let code;
        do {
          code = makeCode();
        } while (rooms.has(code));
        room = {
          code,
          host: socket,
          viewer: undefined,
          codeExpiresAt: now() + CODE_TTL_MS,
          sessionExpiresAt: now() + SESSION_TTL_MS
        };
        role = "host";
        rooms.set(code, room);
        send(socket, { type: "registered", code, expiresAt: room.codeExpiresAt });
        return;
      }

      if (role === undefined && message.type === "join" && typeof message.code === "string") {
        const candidate = rooms.get(message.code.toUpperCase());
        if (!candidate || candidate.viewer || now() >= candidate.codeExpiresAt || candidate.host.readyState !== WebSocket.OPEN) {
          send(socket, { type: "error", reason: "invalid-or-expired-code" });
          return;
        }
        room = candidate;
        role = "viewer";
        room.viewer = socket;
        room.codeExpiresAt = 0;
        send(socket, { type: "paired" });
        send(room.host, { type: "viewer-joined" });
        return;
      }

      if (!room || rooms.get(room.code) !== room || !room.viewer) {
        send(socket, { type: "error", reason: "not-paired" });
        return;
      }
      if (!ALLOWED_SIGNAL_TYPES.has(message.type)) {
        send(socket, { type: "error", reason: "unsupported-message" });
        return;
      }
      if ((message.type === "offer" && role !== "host") || (message.type === "answer" && role !== "viewer")) {
        send(socket, { type: "error", reason: "invalid-signal-role" });
        return;
      }
      if (message.type === "end") {
        removeRoom(room, "ended-by-peer");
        return;
      }
      if (message.type === "offer" || message.type === "answer") {
        const sdp = message.payload?.sdp;
        const mediaSections = typeof sdp === "string" ? sdp.split(/\r?\nm=/).slice(1) : [];
        const invalidMedia = mediaSections.length === 0
          || mediaSections.some((section) => !section.startsWith("video "))
          || (message.type === "answer" && mediaSections.some((section) => !/(?:^|\r?\n)a=(?:recvonly|inactive)\r?$/m.test(section)));
        if (typeof sdp !== "string" || sdp.length > 200_000 || invalidMedia) {
          send(socket, { type: "error", reason: "invalid-media-description" });
          return;
        }
      } else if (message.type === "ice") {
        const candidate = message.payload?.candidate;
        if (typeof candidate !== "string" || candidate.length > 4096) {
          send(socket, { type: "error", reason: "invalid-ice-candidate" });
          return;
        }
      }
      const peer = role === "host" ? room.viewer : room.host;
      send(peer, { type: message.type, payload: message.payload });
    });

    socket.on("close", () => {
      if (room && rooms.get(room.code) === room) removeRoom(room, "peer-disconnected");
    });
    socket.on("error", () => {
      if (room && rooms.get(room.code) === room) removeRoom(room, "peer-error");
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30_000);
  heartbeat.unref();

  sockets.on("close", () => {
    clearInterval(expiryTimer);
    clearInterval(heartbeat);
  });

  return {
    close() {
      for (const room of rooms.values()) removeRoom(room, "server-shutdown");
      for (const socket of sockets.clients) {
        if (socket.readyState === WebSocket.OPEN) socket.close(1001, "Server shutting down");
      }
      sockets.close();
    },
    get roomCount() {
      return rooms.size;
    }
  };
}

module.exports = { createRelayServer };
