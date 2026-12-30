import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { root, ensureEnv } from "./env.mjs";

for (const dir of ["backend", "frontend"]) {
  if (!fs.existsSync(path.join(root, dir, "node_modules"))) {
    console.error(`${dir}/node_modules is missing. Run "npm run setup" first.`);
    process.exit(1);
  }
}
if (ensureEnv()) console.log("Created backend/.env with a new random JWT secret.");

const children = ["backend", "frontend"].map((dir) => {
  const child = spawn("npm", ["run", "dev"], { cwd: path.join(root, dir), stdio: "inherit", shell: true });
  child.on("exit", (code) => {
    if (code) console.error(`\n${dir} stopped with an error (code ${code}).`);
    shutdown();
  });
  return child;
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  for (const c of children) c.kill();
  setTimeout(() => process.exit(0), 300);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log("\nFrontend: http://localhost:5173    Backend: http://localhost:4000/api/health\n");
