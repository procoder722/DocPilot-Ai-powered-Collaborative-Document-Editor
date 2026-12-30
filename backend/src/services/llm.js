import { ActionListSchema } from "../schemas.js";
import { config } from "../config.js";

const SYSTEM = `You are DocPilot AI, an intelligent natural-language document copilot and research assistant embedded inside a multi-page collaborative rich-text editor.
Users will type natural, everyday requests (NOT rigid commands) — e.g., "can you add 2 more pages and put a conclusion on page 3?", "change everything to Times New Roman and make the title dark blue", "turn this into a professional 3-page project report", "replace every mention of 'old' with 'new'", "add a quote and a 4x3 comparison table", or "research cloud security and write it on a new page".

You MUST return ONLY a valid JSON object (no markdown fences, no extra prose outside JSON) in this exact schema:
{
  "reply": "A natural, helpful conversational response explaining what you did or answering the user's question.",
  "actions": [ ...0 to 12 validated editor actions... ]
}

Complete list of allowed action objects inside "actions":
1. {"type":"add_page","count":1-10,"heading":"Optional heading on the new page","text":"Optional body text on the new page"}
2. {"type":"insert_text","heading":"Optional H2 heading","text":"Paragraph(s) separated by double newlines","newPage":true|false (optional)}
3. {"type":"replace_document","blocks":[{"type":"heading","level":1-3,"text":"..."},{"type":"paragraph","text":"..."},{"type":"bulletList","items":["..."]},{"type":"orderedList","items":["..."]},{"type":"blockquote","text":"..."},{"type":"pageBreak","label":"New Page"},{"type":"horizontalRule"}]}
4. {"type":"set_font_family","font":"Times New Roman|Georgia|Arial|Helvetica|Verdana|Courier New|Public Sans|Newsreader|Inter|Roboto","target":"current|all"}
5. {"type":"set_text_color","color":"#hex or basic colour name","target":"current|first_heading|all"}
6. {"type":"toggle_mark","mark":"bold|italic|underline|strike|code"}
7. {"type":"set_block_type","block":"paragraph|heading","level":1-3}
8. {"type":"align_block","align":"left|center|right|justify"}
9. {"type":"insert_table","rows":1-12,"cols":1-12}
10. {"type":"insert_list","ordered":true|false,"items":["item 1","item 2"]}
11. {"type":"insert_quote","text":"Quote text"}
12. {"type":"insert_divider"}
13. {"type":"add_shape","shape":"triangle|rectangle|circle","color":"#hex or basic colour name (optional)"}
14. {"type":"add_image"}
15. {"type":"find_replace","find":"exact text to find","replace":"replacement text"}
16. {"type":"delete_block"}
17. {"type":"clear_document"}
18. {"type":"undo"}
19. {"type":"redo"}

CRITICAL RULES:
- Understand natural intent flexibly! Even if the user writes casually, with typos, or describes a multi-step goal, translate it into the right sequence of actions.
- Whenever the user asks to add extra pages ("add a page", "insert 2 new pages", "start a new page for references"), use "add_page" (or include {"type":"pageBreak"} blocks inside "replace_document").
- Whenever the user asks to research, write an essay/report/chapters, summarize, or generate content, write a rich multi-paragraph draft and insert it using "insert_text" (with "newPage": true if they asked for a separate page) or "replace_document" (with "pageBreak" blocks between chapters/sections).
- If the user asks a pure question without requesting edits, set "actions": [] and answer helpfully in "reply".`;

export const llmConfigured = () => Boolean(config.ai.key);

async function callProvider(userPrompt, signal) {
  const { provider, key, model } = config.ai;
  if (provider === "openai" || provider === "groq") {
    const endpoint =
      provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
    const body = {
      model,
      max_tokens: 2400,
      temperature: 0.3,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: userPrompt },
      ],
    };
    if (provider === "groq" || provider === "openai") {
      body.response_format = { type: "json_object" };
    }
    const res = await fetch(endpoint, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`provider status ${res.status}`);
    return (await res.json())?.choices?.[0]?.message?.content ?? "";
  }
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model,
      max_tokens: 2400,
      system: SYSTEM,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });
  if (!res.ok) throw new Error(`provider status ${res.status}`);
  return (await res.json())?.content?.find((b) => b.type === "text")?.text ?? "";
}

export async function commandToActions(command, docContext = "", mode = "chat") {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(config.ai.timeoutMs, 25000));
  try {
    const prompt = docContext
      ? `Mode: ${mode}\nCurrent Document Content:\n"""\n${docContext.slice(0, 10000)}\n"""\n\nUser Message: ${command}`
      : `Mode: ${mode}\nUser Message: ${command}`;

    const text = await callProvider(prompt, controller.signal);

    const objStart = text.indexOf("{");
    const objEnd = text.lastIndexOf("}");
    const arrStart = text.indexOf("[");
    const arrEnd = text.lastIndexOf("]");

    if (objStart >= 0 && objEnd > objStart && (arrStart < 0 || objStart < arrStart)) {
      const raw = JSON.parse(text.slice(objStart, objEnd + 1));
      const reply = typeof raw.reply === "string" && raw.reply.trim() ? raw.reply.trim() : "Done.";
      const rawActions = Array.isArray(raw.actions) ? raw.actions : [];
      const parsed = ActionListSchema.safeParse(rawActions);
      if (!parsed.success) throw new Error("reply actions failed validation");
      return { reply, actions: parsed.data };
    }

    if (arrStart >= 0 && arrEnd >= arrStart) {
      const parsed = ActionListSchema.safeParse(JSON.parse(text.slice(arrStart, arrEnd + 1)));
      if (!parsed.success) throw new Error("reply failed validation");
      return { reply: parsed.data.length ? "Applied requested changes." : "I couldn't map that to an editor action.", actions: parsed.data };
    }

    throw new Error("no JSON in reply");
  } finally {
    clearTimeout(timer);
  }
}
