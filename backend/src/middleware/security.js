import mongoose from "mongoose";
import { config, isAllowedOrigin } from "../config.js";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function originCheck(allowed = config.clientOrigins) {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (UNSAFE.has(req.method) && origin && !isAllowedOrigin(origin, allowed)) {
      return res.status(403).json({ error: "Origin not allowed." });
    }
    next();
  };
}

export function requireDb(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: "Database is not connected. Start MongoDB and try again." });
  }
  next();
}
