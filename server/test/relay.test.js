import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "node:http";
import WebSocket from "ws";
import { createRelayServer } from "../src/relay.js";

let server;
let relay;
let port;
let nextCode = 0;

before(async () => {
  server = createServer();
  relay = createRelayServer(server, { makeCode: () => `TEST${String(++nextCode).padStart(16, "0")}` });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});

after(async () => {
  relay.close();
  await new Promise((resolve) => server.close(resolve));
});

function connect() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function nextMessage(socket) {
  return new Promise((resolve, reject) => {
    socket.once("message", (data) => resolve(JSON.parse(data.toString())));
    socket.once("error", reject);
  });
}

test("pairs one viewer and forwards only WebRTC signaling", { timeout: 10_000 }, async () => {
  const host = await connect();
  const registeredPromise = nextMessage(host);
  host.send(JSON.stringify({ type: "register" }));
  const registered = await registeredPromise;
  assert.equal(registered.type, "registered");

  const viewer = await connect();
  const pairedMessage = nextMessage(viewer);
  const joinedMessage = nextMessage(host);
  viewer.send(JSON.stringify({ type: "join", code: registered.code.toLowerCase() }));
  assert.equal((await pairedMessage).type, "paired");
  assert.equal((await joinedMessage).type, "viewer-joined");

  const receivedOffer = nextMessage(viewer);
  const offer = { type: "offer", payload: { sdp: "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n" } };
  host.send(JSON.stringify(offer));
  assert.deepEqual(await receivedOffer, offer);

  const secondViewer = await connect();
  const secondViewerError = nextMessage(secondViewer);
  secondViewer.send(JSON.stringify({ type: "join", code: registered.code }));
  assert.equal((await secondViewerError).reason, "invalid-or-expired-code");
  secondViewer.close();

  const receivedAnswer = nextMessage(host);
  const answer = { type: "answer", payload: { sdp: "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=recvonly\r\n" } };
  viewer.send(JSON.stringify(answer));
  assert.deepEqual(await receivedAnswer, answer);

  const rejected = nextMessage(viewer);
  viewer.send(JSON.stringify({ type: "execute", payload: "anything" }));
  assert.equal((await rejected).reason, "unsupported-message");
  const rejectedApplication = nextMessage(host);
  host.send(JSON.stringify({ type: "offer", payload: { sdp: "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n" } }));
  assert.equal((await rejectedApplication).reason, "invalid-media-description");
  const rejectedSendDirection = nextMessage(viewer);
  viewer.send(JSON.stringify({ type: "answer", payload: { sdp: "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=sendrecv\r\n" } }));
  assert.equal((await rejectedSendDirection).reason, "invalid-media-description");
  host.close();
  viewer.close();
});

test("rejects expired pairing codes", { timeout: 10_000 }, async () => {
  let time = 10_000;
  const shortLivedServer = createServer();
  const shortLivedRelay = createRelayServer(shortLivedServer, { now: () => time, makeCode: () => `EXPIRE${"0".repeat(14)}` });
  await new Promise((resolve) => shortLivedServer.listen(0, "127.0.0.1", resolve));
  const localPort = shortLivedServer.address().port;
  const host = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${localPort}`);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
  const registeredPromise = nextMessage(host);
  host.send(JSON.stringify({ type: "register" }));
  const registered = await registeredPromise;
  time += 4 * 60 * 1000;
  const viewer = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${localPort}`);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
  const rejected = nextMessage(viewer);
  viewer.send(JSON.stringify({ type: "join", code: registered.code }));
  assert.equal((await rejected).reason, "invalid-or-expired-code");
  host.close();
  viewer.close();
  shortLivedRelay.close();
  await new Promise((resolve) => shortLivedServer.close(resolve));
});
