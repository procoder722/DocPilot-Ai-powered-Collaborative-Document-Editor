const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const NAMED = {
  black: "#111827", white: "#ffffff", gray: "#6b7280", grey: "#6b7280",
  red: "#dc2626", orange: "#ea580c", yellow: "#ca8a04", green: "#16a34a",
  teal: "#0d9488", blue: "#2563eb", purple: "#7c3aed", pink: "#db2777",
};

export function safeColor(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return HEX.test(s) ? s : NAMED[s] ?? null;
}

const SAFE_FONTS = new Set([
  "Times New Roman", "Georgia", "Arial", "Helvetica", "Verdana",
  "Courier New", "Public Sans", "Newsreader", "Inter", "Roboto",
]);

export function safeFont(v) {
  if (typeof v !== "string") return null;
  const clean = v.trim().replace(/^["']|["']$/g, "");
  for (const f of SAFE_FONTS) {
    if (f.toLowerCase() === clean.toLowerCase()) return f;
  }
  return null;
}

const IMG = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const MAX_DOC_CHARS = 2_000_000;

export function assertSafeContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content) || content.type !== "doc" || !Array.isArray(content.content)) {
    throw new Error("Document must be a doc object with a content list.");
  }
  if (JSON.stringify(content).length > MAX_DOC_CHARS) throw new Error("Document is too large.");
  let nodes = 0;
  const walk = (v, depth) => {
    if (depth > 40) throw new Error("Document is nested too deeply.");
    if (++nodes > 100000) throw new Error("Document has too many nodes.");
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (v && typeof v === "object") {
      for (const [k, val] of Object.entries(v)) {
        if (k.startsWith("$") || k.includes(".") || k === "__proto__" || k === "constructor" || k === "prototype") {
          throw new Error("Document contains a forbidden key.");
        }
        walk(val, depth + 1);
      }
      if (v.type === "image" && !(typeof v.attrs?.src === "string" && IMG.test(v.attrs.src))) {
        throw new Error("Images must be uploaded PNG, JPEG, WebP or GIF files.");
      }
    }
  };
  walk(content, 0);
  return content;
}
