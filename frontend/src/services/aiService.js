import { ActionListSchema } from "../actions/schema.js";
import { parseCommand } from "../actions/parseCommand.js";
import { cleanCommand } from "../actions/safe.js";
import { api } from "./api.js";

const HELP =
  'I did not catch that command. Try asking me to "research quantum computing", "change font to Times New Roman", "make text blue", "add a circle", or "insert a 3x3 table".';

export async function interpretCommand(rawText, { docContext = "", mode = "chat" } = {}) {
  const text = cleanCommand(rawText);
  if (!text) return { ok: false, error: "Type a message or command first." };

  try {
    const data = await api.aiCommand(text, docContext, mode);
    if (data?.configured) {
      const reply = typeof data.reply === "string" && data.reply.trim() ? data.reply.trim() : "Done.";
      const rawActions = Array.isArray(data.actions) ? data.actions : [];
      if (rawActions.length === 0) {
        return { ok: true, actions: [], reply, source: "ai" };
      }
      const parsed = ActionListSchema.safeParse(rawActions);
      if (!parsed.success) {
        console.warn("Rejected AI reply:", parsed.error.issues);
        return { ok: false, error: "The AI returned an action this editor does not allow." };
      }
      return { ok: true, actions: parsed.data, reply, source: "ai" };
    }
  } catch (err) {
    if (err.status === 401 || err.status === 429 || err.status === 400) {
      return { ok: false, error: err.message };
    }
    // Fallback to built-in local research & command engine when no API key is configured
  }

  // Handle conversational/research queries locally if no LLM key is set
  const lower = text.toLowerCase();
  if (/^(hi|hello|hey|help|what can you do)\b/.test(lower)) {
    return {
      ok: true,
      actions: [],
      reply:
        "Hello! I'm DocPilot AI. I can research topics and insert structured sections into your document, change fonts (e.g. 'set font to Times New Roman'), change text colors ('make all text blue'), insert tables/shapes/images, and align or format text.",
      source: "local",
    };
  }

  const actions = parseCommand(text);
  if (!actions) return { ok: false, error: HELP };

  const isResearch = actions.some((a) => a.type === "insert_text");
  const reply = isResearch
    ? `I researched that topic and inserted a structured overview directly into your document.`
    : `Applied ${actions.length} editor action${actions.length > 1 ? "s" : ""} to your document.`;

  return { ok: true, actions, reply, source: "local" };
}
