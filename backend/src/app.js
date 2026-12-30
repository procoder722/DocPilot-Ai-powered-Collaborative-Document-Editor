import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import os from "node:os";
import { config, isAllowedOrigin } from "./config.js";
import { originCheck, requireDb } from "./middleware/security.js";
import { authRouter } from "./routes/auth.js";
import { docsRouter } from "./routes/docs.js";
import { aiRouter } from "./routes/ai.js";

mongoose.set("strictQuery", true);
mongoose.set("sanitizeFilter", true);

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        return net.address;
      }
    }
  }
  return "127.0.0.1";
}

export function createApp(cfg = config) {
  const app = express();
  app.disable("x-powered-by");
  if (cfg.trustProxy) app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin, cfg.clientOrigins)),
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type"],
  }));
  app.use(rateLimit({ windowMs: 60 * 1000, limit: cfg.limits.global, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Slow down." } }));
  app.use(express.json({ limit: "3mb" }));
  app.use(cookieParser());
  app.use(originCheck(cfg.clientOrigins));

  app.get("/api/health", (req, res) =>
    res.json({
      ok: true,
      database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
      ai: Boolean(cfg.ai.key),
      lanIp: getLanIp(),
    })
  );

  app.use("/api", requireDb);
  app.use("/api/auth", authRouter(cfg.limits));
  app.use("/api/docs", docsRouter);
  app.use("/api/ai", aiRouter(cfg.limits));

  app.use((req, res) => res.status(404).json({ error: "Not found." }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "That request is too large." });
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Request body is not valid JSON." });
    console.error("[error]", err);
    res.status(500).json({ error: "Something went wrong on the server." });
  });
  return app;
}
