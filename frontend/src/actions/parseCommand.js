import { COLOR_NAMES, FONT_FAMILIES, MARKS } from "./safe.js";

const ADD = /\b(add|insert|draw|create|put|write|generate|draft|make|append|start)\b/;
const CHANGE = /\b(make|turn|convert|change|set|apply|use|switch|format|style|update)\b/;
const COLOR_RE = new RegExp(`\\b(${COLOR_NAMES.join("|")})\\b|#(?:[0-9a-f]{6}|[0-9a-f]{3})\\b`, "i");

function stripConversationalFiller(text) {
  return text
    .replace(/^(?:hey|hi|hello|please|can you|could you|would you|i want to|i need to|i would like to|help me|kindly|just)\s+/gi, "")
    .replace(/^(?:please|can you|could you|to)\s+/gi, "")
    .trim();
}

function findColor(t) {
  const m = t.match(COLOR_RE);
  return m ? m[0].toLowerCase() : null;
}

function findFont(t) {
  for (const f of FONT_FAMILIES) {
    if (t.includes(f.toLowerCase())) return f;
  }
  if (/\btimes\b/.test(t)) return "Times New Roman";
  if (/\bcourier\b|\bmonospace\b/.test(t)) return "Courier New";
  if (/\bserif\b/.test(t)) return "Georgia";
  if (/\bsans\b/.test(t)) return "Arial";
  return null;
}

function generateLocalResearch(topic, newPage = false) {
  const cleanTopic = topic.replace(/[.?!]+$/, "").trim();
  const title = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
  return {
    type: "insert_text",
    newPage,
    heading: `Research Overview: ${title}`,
    text: `1. Background & Context: ${title} represents an important area of study with growing impact across academic and practical applications. Understanding its foundational principles allows researchers and practitioners to evaluate trade-offs systematically.\n\n2. Key Findings & Core Themes:\n• Architecture & Methodology: Modern implementations emphasize modular design, scalability, and verifiable evaluation metrics.\n• Challenges & Limitations: Primary bottlenecks include data quality, latency constraints, and governance across distributed workflows.\n• Future Directions: Emerging work focuses on automation, real-time collaboration, and improved interpretability.\n\n3. Conclusion: Further empirical evaluation and structured documentation will strengthen reproducibility and adoption of ${title}.`,
  };
}

function parseOne(rawSegment) {
  const cleaned = stripConversationalFiller(rawSegment);
  const t = cleaned.toLowerCase();
  if (!t) return null;

  if (/^(undo|undo that|revert|go back)$/.test(t)) return { type: "undo" };
  if (/^(redo|redo that)$/.test(t)) return { type: "redo" };

  if (/\b(clear|wipe|reset)\b.*\b(doc|document|page|everything|all)\b/.test(t)) {
    return { type: "clear_document" };
  }

  if (/\b(delete|remove|erase)\b/.test(t)) return { type: "delete_block" };

  // Find & replace: e.g. replace "foo" with "bar" or change foo to bar
  const replaceMatch = cleaned.match(
    /^(?:find\s+and\s+)?replace\s+["']?(.+?)["']?\s+(?:with|to|by)\s+["']?(.+?)["']?$/i
  );
  if (replaceMatch) {
    return { type: "find_replace", find: replaceMatch[1].trim(), replace: replaceMatch[2].trim() };
  }

  // Extra pages / page breaks: e.g. "add a page", "add 3 extra pages", "insert new page titled Chapter 2"
  if (/\b(page|pages|page break)\b/.test(t) && (ADD.test(t) || /\bnew\b|\bextra\b|\bmore\b|\bnext\b/.test(t))) {
    const countMatch = t.match(/\b(\d+)\s*(?:extra|new|more|blank)?\s*pages?\b/);
    const count = countMatch ? Math.min(10, Math.max(1, Number(countMatch[1]))) : 1;
    const headingMatch = cleaned.match(/\b(?:titled|called|with heading|heading)\s+["']?(.+?)["']?$/i);
    const action = { type: "add_page", count };
    if (headingMatch?.[1]) action.heading = headingMatch[1].trim();
    return action;
  }

  // Research / write / draft / outline / explain / summarize
  const researchMatch = cleaned.match(
    /^(?:research|write\s+(?:a\s+)?(?:research\s+)?(?:note|summary|section|report|overview|article|paragraph|introduction|abstract|conclusion|essay)\s+(?:on|about)|draft\s+(?:a\s+)?(?:section\s+)?(?:on|about)|explain|summarize)\s+(.+)$/i
  );
  if (researchMatch && researchMatch[1].trim().length >= 2) {
    const onNewPage = /\b(?:on\s+(?:a\s+)?new\s+page|separate\s+page)\b/i.test(cleaned);
    const topic = researchMatch[1].replace(/\b(?:on\s+(?:a\s+)?new\s+page|separate\s+page)\b/gi, "").trim();
    return generateLocalResearch(topic, onNewPage);
  }

  // Insert list: "add a bullet list of apple, banana, orange" or "insert numbered list: step 1, step 2"
  const listMatch = cleaned.match(/\b(bullet|numbered|ordered)\s+list\b(?:\s*(?:of|with|:)\s*(.+))?$/i);
  if (listMatch) {
    const ordered = listMatch[1].toLowerCase() !== "bullet";
    const rawItems = listMatch[2]
      ? listMatch[2].split(/,|;|\band\b/).map((s) => s.trim()).filter(Boolean)
      : ["First item", "Second item", "Third item"];
    return { type: "insert_list", ordered, items: rawItems.length ? rawItems : ["Item 1", "Item 2"] };
  }

  // Blockquote
  const quoteMatch = cleaned.match(/\b(?:quote|blockquote|callout)\b(?:\s*[:\-]?\s*["']?(.+?)["']?)?$/i);
  if (quoteMatch && ADD.test(t)) {
    return { type: "insert_quote", text: quoteMatch[1]?.trim() || "Insert your quote here." };
  }

  // Horizontal rule / divider
  if (/\b(divider|horizontal rule|horizontal line|separator)\b/.test(t) && ADD.test(t)) {
    return { type: "insert_divider" };
  }

  // Font family changes
  const font = findFont(t);
  if (font && (CHANGE.test(t) || /\bfont\b|\btypeface\b/.test(t))) {
    const action = { type: "set_font_family", font };
    if (/\b(all|entire|whole|document|everything)\b/.test(t)) action.target = "all";
    return action;
  }

  if (/\btable\b/.test(t) && (ADD.test(t) || /\bmake\b/.test(t))) {
    const rows = t.match(/(\d+)\s*rows?\b/);
    const cols = t.match(/(\d+)\s*col(?:umn)?s?\b/);
    const by = t.match(/(\d+)\s*(?:x|by)\s*(\d+)/);
    return {
      type: "insert_table",
      rows: Number(rows?.[1] ?? by?.[1] ?? 3),
      cols: Number(cols?.[1] ?? by?.[2] ?? 3),
    };
  }

  if (/\b(image|picture|photo)\b/.test(t) && (ADD.test(t) || /\bupload\b/.test(t))) {
    return { type: "add_image" };
  }

  const shape = t.match(/\b(triangle|rectangle|square|circle)\b/);
  if (shape && ADD.test(t)) {
    const color = findColor(t);
    const action = { type: "add_shape", shape: shape[1] === "square" ? "rectangle" : shape[1] };
    if (color) action.color = color;
    return action;
  }

  const color = findColor(t);
  if (color && (CHANGE.test(t) || /\bcolou?r\b|\bpaint\b|\btext\b|\bfont\b/.test(t))) {
    const action = { type: "set_text_color", color };
    if (/\b(heading|title)\b/.test(t)) action.target = "first_heading";
    else if (/\b(all|entire|whole|document|everything)\b/.test(t)) action.target = "all";
    return action;
  }

  if (/\b(center|centre)\b/.test(t)) return { type: "align_block", align: "center" };
  if (/\bjustif(y|ied)\b/.test(t)) return { type: "align_block", align: "justify" };
  const align = t.match(/\b(left|right)[ -]?align(?:ed)?\b|\balign\b.*\b(left|right)\b/);
  if (align) return { type: "align_block", align: align[1] ?? align[2] };

  const mark = t.match(/\b(bold|italic|underline|strike(?:through)?|code)\b/);
  if (mark) {
    const name = mark[1].startsWith("strike") ? "strike" : mark[1];
    if (MARKS.includes(name)) return { type: "toggle_mark", mark: name };
  }

  if (CHANGE.test(t) && /\b(heading|title|h[123])\b/.test(t)) {
    const level = t.match(/\bh([123])\b|\b(?:heading|level)\s*([123])\b/);
    return { type: "set_block_type", block: "heading", level: Number(level?.[1] ?? level?.[2] ?? 1) };
  }
  if (CHANGE.test(t) && /\b(paragraph|normal text|body text)\b/.test(t)) {
    return { type: "set_block_type", block: "paragraph" };
  }

  // Direct text insertion: e.g. 'write "Hello world"' or 'add paragraph: Welcome to DocPilot'
  const directWrite = cleaned.match(/^(?:write|add paragraph|insert paragraph|add text|insert text|type)\s*[:\-]?\s*["']?(.+?)["']?$/i);
  if (directWrite && directWrite[1].trim()) {
    return { type: "insert_text", text: directWrite[1].trim() };
  }

  return null;
}

export function parseCommand(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return null;

  const direct = parseOne(raw);
  if (direct && (direct.type === "insert_text" || direct.type === "find_replace" || direct.type === "insert_list" || direct.type === "insert_quote")) {
    return [direct];
  }

  const parts = raw.split(/\s+(?:and then|then|and|also)\s+/i);
  if (parts.length > 1) {
    const actions = parts.map((p) => parseOne(p));
    if (actions.every(Boolean)) return actions;
  }

  return direct ? [direct] : null;
}
