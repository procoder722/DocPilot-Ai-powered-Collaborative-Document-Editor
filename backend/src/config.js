import "dotenv/config";
import crypto from "node:crypto";

const env = process.env;
const isProd = env.NODE_ENV === "production";

const realKey = (v) => typeof v === "string" && v.trim().length >= 20 && !/^(your|paste|xxx|changeme)/i.test(v.trim());

function jwtSecret() {
  if (env.JWT_SECRET && env.JWT_SECRET !== "__GENERATED__" && env.JWT_SECRET.length >= 32) return env.JWT_SECRET;
  if (isProd) throw new Error("JWT_SECRET must be set (32+ characters) in production.");
  console.warn("[config] JWT_SECRET not set. Using a temporary one; logins reset when the server restarts. Run `npm run setup`.");
  return crypto.randomBytes(48).toString("hex");
}

const provider = (env.AI_PROVIDER || "groq").toLowerCase();
const apiKey =
  provider === "groq"
    ? env.GROQ_API_KEY
    : provider === "openai"
    ? env.OPENAI_API_KEY
    : env.ANTHROPIC_API_KEY;

const defaultModel =
  provider === "groq"
    ? "openai/gpt-oss-120b"
    : provider === "openai"
    ? "gpt-4o-mini"
    : "claude-sonnet-5-5";

const test = env.NODE_ENV === "test";

export function isAllowedOrigin(origin, allowedList = config.clientOrigins) {
  if (!origin) return true;
  if (allowedList.includes(origin)) return true;
  if (!isProd) {
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(origin)) {
      return true;
    }
  }
  return false;
}

export const config = {
  env: env.NODE_ENV || "development",
  isProd,
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || "mongodb://127.0.0.1:27017/docpilot",
  jwtSecret: jwtSecret(),
  clientOrigins: (env.CLIENT_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173").split(",").map((s) => s.trim()).filter(Boolean),
  cookieName: "docpilot_token",
  cookieSecure: isProd,
  cookieSameSite: (env.COOKIE_SAMESITE || "lax").toLowerCase(),
  tokenDays: 7,
  trustProxy: env.TRUST_PROXY === "1",
  ai: {
    provider,
    key: realKey(apiKey) ? apiKey.trim() : null,
    model: env.AI_MODEL || defaultModel,
    timeoutMs: 15000,
  },
  limits: { global: test ? 10000 : 300, auth: test ? 10000 : 10, ai: test ? 10000 : 20 },
  maxDocsPerUser: 200,
};
