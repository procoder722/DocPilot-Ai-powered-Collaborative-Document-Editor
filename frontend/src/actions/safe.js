export const SHAPES = ["triangle", "rectangle", "circle"];
export const ALIGNS = ["left", "center", "right", "justify"];
export const MARKS = ["bold", "italic", "underline", "strike", "code"];

export const FONT_FAMILIES = [
  "Times New Roman",
  "Georgia",
  "Arial",
  "Helvetica",
  "Verdana",
  "Courier New",
  "Public Sans",
  "Newsreader",
  "Inter",
  "Roboto",
];

export const DEFAULT_SHAPE_COLOR = "#4b3fd1";
export const MAX_COMMAND_LENGTH = 2000;
export const MAX_ACTIONS_PER_COMMAND = 12;
export const MAX_TABLE_SIZE = 12;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export const NAMED_COLORS = {
  black: "#111827",
  white: "#ffffff",
  gray: "#6b7280",
  grey: "#6b7280",
  red: "#dc2626",
  orange: "#ea580c",
  yellow: "#ca8a04",
  green: "#16a34a",
  teal: "#0d9488",
  blue: "#2563eb",
  purple: "#7c3aed",
  pink: "#db2777",
};

export const COLOR_NAMES = Object.keys(NAMED_COLORS);

export function safeColor(value) {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (HEX.test(v)) return v;
  return NAMED_COLORS[v] ?? null;
}

export function safeFont(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().replace(/^["']|["']$/g, "");
  for (const f of FONT_FAMILIES) {
    if (f.toLowerCase() === clean.toLowerCase()) return f;
  }
  return null;
}

export function cleanCommand(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, MAX_COMMAND_LENGTH);
}
