import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createRelayServer } = require("../../windows/relay-core.cjs");

export { createRelayServer };
