import { createServer } from "node:http";
import { createRelayServer } from "./relay.js";

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ status: "ok", service: "ios-remote-control-relay" }));
    return;
  }
  response.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  response.end("Not found");
});

const relay = createRelayServer(server);
server.listen(port, "0.0.0.0", () => {
  console.log(`Signaling relay listening on port ${port}. Put it behind HTTPS/WSS before connecting phones.`);
});

function shutdown() {
  relay.close();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
