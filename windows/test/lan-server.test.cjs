const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { WebSocket } = require("ws");
const {
  createLanServer,
  getLanAddresses,
  isAllowedLanClient,
  isAllowedOrigin,
  isPrivateIpv4
} = require("../lan-server.cjs");

let fixtureRoot;
let host;
let baseUrl;

before(async () => {
  fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "screen-view-lan-"));
  await fs.writeFile(path.join(fixtureRoot, "index.html"), "<h1>Screen View</h1>");
  host = createLanServer({ webRoot: fixtureRoot, host: "127.0.0.1" });
  await host.start();
  baseUrl = `http://127.0.0.1:${host.port}`;
});

after(async () => {
  await host?.stop();
  await fs.rm(fixtureRoot, { recursive: true, force: true });
});

test("serves the iPhone viewer and a local health check", async () => {
  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /Screen View/);

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok", service: "screen-view-local" });
  assert.equal((await fetch(`${baseUrl}/`, { method: "POST" })).status, 405);
});

test("limits the local WebSocket relay to same-origin clients", async () => {
  const socketUrl = `${baseUrl.replace(/^http/, "ws")}/`;
  const socket = new WebSocket(socketUrl, { origin: baseUrl });
  await once(socket, "open");
  socket.send(JSON.stringify({ type: "register" }));
  const [data] = await once(socket, "message");
  const message = JSON.parse(data.toString());
  assert.equal(message.type, "registered");
  assert.match(message.code, /^[A-F0-9]{20}$/);
  socket.terminate();

  const rejected = new WebSocket(socketUrl, { origin: "https://attacker.example" });
  const [request, response] = await once(rejected, "unexpected-response");
  assert.equal(response.statusCode, 401);
  request.destroy();

  assert.equal(isAllowedOrigin({
    headers: { origin: "null", host: "192.168.1.10:3000" },
    socket: { remoteAddress: "192.168.1.20" }
  }), false);
  assert.equal(isAllowedOrigin({
    headers: { origin: "http://192.168.1.10:3000", host: "192.168.1.10:3000" },
    socket: { remoteAddress: "192.168.1.20" }
  }), true);
  assert.equal(isAllowedOrigin({
    headers: { origin: "file://", host: "127.0.0.1:3000" },
    socket: { remoteAddress: "127.0.0.1" }
  }), true);
});

test("pairs the Windows host with an iPhone viewer on the local page", async () => {
  const socketUrl = `${baseUrl.replace(/^http/, "ws")}/`;
  const windowsHost = new WebSocket(socketUrl, { origin: "file://" });
  await once(windowsHost, "open");
  const registeredPromise = once(windowsHost, "message");
  windowsHost.send(JSON.stringify({ type: "register" }));
  const [registeredData] = await registeredPromise;
  const registered = JSON.parse(registeredData.toString());

  const iPhoneViewer = new WebSocket(socketUrl, { origin: baseUrl });
  await once(iPhoneViewer, "open");
  const pairedPromise = once(iPhoneViewer, "message");
  const joinedPromise = once(windowsHost, "message");
  iPhoneViewer.send(JSON.stringify({ type: "join", code: registered.code }));
  assert.equal(JSON.parse((await pairedPromise)[0].toString()).type, "paired");
  assert.equal(JSON.parse((await joinedPromise)[0].toString()).type, "viewer-joined");

  const receivedOffer = once(iPhoneViewer, "message");
  const offer = { type: "offer", payload: { sdp: "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n" } };
  windowsHost.send(JSON.stringify(offer));
  assert.deepEqual(JSON.parse((await receivedOffer)[0].toString()), offer);

  windowsHost.close();
  iPhoneViewer.close();
});

test("accepts only private IPv4 LAN addresses", () => {
  assert.equal(isPrivateIpv4("10.0.0.1"), true);
  assert.equal(isPrivateIpv4("172.31.0.1"), true);
  assert.equal(isPrivateIpv4("192.168.1.1"), true);
  assert.equal(isPrivateIpv4("172.32.0.1"), false);
  assert.equal(isPrivateIpv4("169.254.1.1"), false);
  assert.equal(isPrivateIpv4("8.8.8.8"), false);
  assert.equal(isAllowedLanClient("::ffff:192.168.1.10"), true);
  assert.equal(isAllowedLanClient("203.0.113.8"), false);

  const addresses = getLanAddresses({
    WiFi: [{ family: "IPv4", address: "192.168.1.8", internal: false }],
    Ethernet: [{ family: 4, address: "10.0.0.2", internal: false }],
    Loopback: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
    Tunnel: [{ family: "IPv4", address: "198.51.100.8", internal: false }]
  });
  assert.deepEqual(addresses.map(({ address }) => address), ["10.0.0.2", "192.168.1.8"]);
});

test("stops the local host and disconnects idle relay clients", async () => {
  const socket = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/`, { origin: baseUrl });
  await once(socket, "open");
  const closed = once(socket, "close");
  await host.stop();
  await closed;
  assert.equal(host.server.listening, false);
});
