import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self' http://localhost:* http://127.0.0.1:* http://192.168.*:* http://10.*:* ws://localhost:* ws://127.0.0.1:* ws://192.168.*:* ws://10.*:* wss: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const cspPlugin = () => ({
  name: "docpilot-csp",
  transformIndexHtml(html, ctx) {
    if (ctx.server) return html;
    return html.replace(
      "<title>",
      `<meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <title>`
    );
  },
});

export default defineConfig({
  plugins: [react(), cspPlugin()],
  server: {
    host: true,
    port: 5173,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.js"],
    globals: true,
  },
});
