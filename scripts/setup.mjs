import { spawnSync } from "node:child_process";
import path from "node:path";
import { root, ensureEnv } from "./env.mjs";

const major = Number(process.versions.node.split(".")[0]);
if (major < 18) {
  console.error(`Node 18 or newer is required (you have ${process.versions.node}). Install it from https://nodejs.org`);
  process.exit(1);
}

for (const dir of ["backend", "frontend"]) {
  console.log(`\nInstalling ${dir} packages...`);
  const r = spawnSync("npm", ["install", "--no-fund", "--no-audit"], { cwd: path.join(root, dir), stdio: "inherit", shell: true });
  if (r.status !== 0) {
    console.error(`npm install failed in ${dir}.`);
    process.exit(r.status ?? 1);
  }
}

console.log(ensureEnv() ? "\nCreated backend/.env with a new random JWT secret." : "\nbackend/.env already exists, left unchanged.");
console.log("\nSetup done. Make sure MongoDB is running, then start everything with:\n\n  npm run dev\n");
