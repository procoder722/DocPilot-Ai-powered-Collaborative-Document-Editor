import mongoose from "mongoose";
import os from "node:os";
import { config } from "./config.js";
import { createApp } from "./app.js";
import { attachCollabServer } from "./ws/collab.js";

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) return net.address;
    }
  }
  return "127.0.0.1";
}

const app = createApp();
const server = app.listen(config.port, "0.0.0.0", () => {
  const lan = getLanIp();
  console.log(`[server] Local API & WebSocket:   http://localhost:${config.port}`);
  console.log(`[server] Network API & WebSocket: http://${lan}:${config.port}`);
  console.log(`[server] AI: ${config.ai.key ? `${config.ai.provider} (key set)` : "no key set, built-in research & command engine active"}`);
});
attachCollabServer(server, app);

server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `[server] Port ${config.port} is already in use. Change PORT in backend/.env.` : e);
  process.exit(1);
});

let warned = false;
async function connect() {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 4000 });
    await mongoose.connection.syncIndexes();
    console.log("[db] Connected to MongoDB");
    warned = false;
  } catch {
    if (!warned) console.error("[db] Cannot reach MongoDB at the address in MONGODB_URI. Start MongoDB (the one Compass connects to). Retrying every 5 seconds...");
    warned = true;
    setTimeout(connect, 5000);
  }
}
connect();
mongoose.connection.on("disconnected", () => console.warn("[db] Disconnected from MongoDB"));

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => server.close(() => mongoose.disconnect().finally(() => process.exit(0))));
}
process.on("unhandledRejection", (e) => console.error("[unhandled]", e));
