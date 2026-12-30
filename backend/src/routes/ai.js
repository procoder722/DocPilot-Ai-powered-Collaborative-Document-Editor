import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../middleware/auth.js";
import { aiRequestSchema } from "../schemas.js";
import { llmConfigured, commandToActions } from "../services/llm.js";
import { config } from "../config.js";

export function aiRouter(limits = config.limits) {
  const r = Router();
  r.use(requireAuth);
  r.use(rateLimit({ windowMs: 60 * 1000, limit: limits.ai, standardHeaders: true, legacyHeaders: false, message: { error: "Too many AI requests. Wait a minute." } }));

  r.post("/command", async (req, res) => {
    const parsed = aiRequestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Send a message of 1 to 1500 characters." });
    if (!llmConfigured()) return res.json({ configured: false });
    try {
      const result = await commandToActions(parsed.data.command, parsed.data.docContext, parsed.data.mode);
      res.json({ configured: true, reply: result.reply, actions: result.actions });
    } catch (err) {
      console.warn("[ai] request failed:", err.message);
      res.status(502).json({ error: "The AI service could not complete that request. Try again." });
    }
  });
  return r;
}
