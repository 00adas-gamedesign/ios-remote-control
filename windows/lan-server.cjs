const { createServer } = require("node:http");
const { createReadStream } = require("node:fs");
const { stat } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createRelayServer } = require("./relay-core.cjs");

const CONTENT_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".manifest", "application/manifest+json"],
  [".svg", "image/svg+xml"]
]);

function isPrivateIpv4(address) {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  return octets[0] === 10
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168);
}

function isAllowedLanClient(address) {
  const ip = String(address ?? "").replace(/^::ffff:/i, "");
  return ip === "127.0.0.1" || ip === "::1" || isPrivateIpv4(ip);
}

function getLanAddresses(networkInterfaces = os.networkInterfaces()) {
  const addresses = [];
  for (const [name, entries] of Object.entries(networkInterfaces)) {
    for (const entry of entries ?? []) {
      if ((entry.family === "IPv4" || entry.family === 4) && !entry.internal && isPrivateIpv4(entry.address)) {
        addresses.push({ name, address: entry.address });
      }
    }
  }
  return addresses.sort((a, b) => a.name.localeCompare(b.name) || a.address.localeCompare(b.address));
}

function isAllowedOrigin(request) {
  const origin = request.headers.origin;
  const ip = String(request.socket.remoteAddress ?? "").replace(/^::ffff:/i, "");
  const isLoopback = ip === "127.0.0.1" || ip === "::1";
  if (isLoopback && (!origin || origin === "null" || origin === "file://")) return true;
  return typeof origin === "string" && origin === `http://${request.headers.host}`;
}

function createLanServer({ webRoot, host = "0.0.0.0", port = 0 } = {}) {
  if (typeof webRoot !== "string" || !path.isAbsolute(webRoot)) {
    throw new TypeError("webRoot must be an absolute path.");
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError("port must be an integer between 0 and 65535.");
  }

  const root = path.resolve(webRoot);
  const server = createServer(async (request, response) => {
    if (!isAllowedLanClient(request.socket.remoteAddress)) {
      response.writeHead(403, { "cache-control": "no-store" }).end("Local network only");
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { allow: "GET, HEAD", "cache-control": "no-store" }).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? "/", "http://screen-view.local").pathname);
    } catch {
      response.writeHead(400, { "cache-control": "no-store" }).end("Invalid path");
      return;
    }
    if (pathname.includes("\\")) {
      response.writeHead(400, { "cache-control": "no-store" }).end("Invalid path");
      return;
    }
    if (pathname === "/health") {
      response.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff"
      }).end(JSON.stringify({ status: "ok", service: "screen-view-local" }));
      return;
    }

    const relativePath = pathname === "/" || pathname.endsWith("/")
      ? `${pathname}index.html`
      : pathname;
    const filePath = path.resolve(root, `.${relativePath}`);
    const normalizedRoot = process.platform === "win32" ? root.toLowerCase() : root;
    const normalizedFile = process.platform === "win32" ? filePath.toLowerCase() : filePath;
    if (!normalizedFile.startsWith(`${normalizedRoot}${path.sep}`)) {
      response.writeHead(403, { "cache-control": "no-store" }).end("Forbidden");
      return;
    }

    try {
      const file = await stat(filePath);
      if (!file.isFile()) {
        response.writeHead(404, { "cache-control": "no-store" }).end("Not found");
        return;
      }
      response.writeHead(200, {
        "content-type": CONTENT_TYPES.get(path.extname(filePath)) ?? "application/octet-stream",
        "content-length": file.size,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff"
      });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      createReadStream(filePath).pipe(response);
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "EISDIR") {
        console.error("Could not read the local viewer asset:", error);
        response.writeHead(500, { "cache-control": "no-store" }).end("Could not read the viewer");
        return;
      }
      response.writeHead(404, { "cache-control": "no-store" }).end("Not found");
    }
  });
  const relay = createRelayServer(server, {
    verifyClient: ({ req }) => isAllowedLanClient(req.socket.remoteAddress) && isAllowedOrigin(req)
  });
  let stopped = false;

  return {
    server,
    start() {
      if (stopped) return Promise.reject(new Error("The local server has already stopped."));
      if (server.listening) return Promise.resolve(server.address().port);
      return new Promise((resolve, reject) => {
        const onError = (error) => {
          server.off("listening", onListening);
          reject(error);
        };
        const onListening = () => {
          server.off("error", onError);
          resolve(server.address().port);
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, host);
      });
    },
    stop() {
      if (stopped) return Promise.resolve();
      stopped = true;
      relay.close();
      if (!server.listening) return Promise.resolve();
      return new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    },
    get addresses() {
      return getLanAddresses();
    },
    get port() {
      return server.address()?.port;
    }
  };
}

module.exports = { createLanServer, getLanAddresses, isAllowedLanClient, isAllowedOrigin, isPrivateIpv4 };
