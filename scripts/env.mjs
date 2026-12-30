import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Creates backend/.env with a fresh random JWT secret if it does not exist. Never overwrites. */
export function ensureEnv() {
  const target = path.join(root, "backend", ".env");
  if (fs.existsSync(target)) return false;
  const example = fs.readFileSync(path.join(root, "backend", ".env.example"), "utf8");
  fs.writeFileSync(target, example.replace("__GENERATED__", crypto.randomBytes(48).toString("hex")), { mode: 0o600 });
  return true;
}
