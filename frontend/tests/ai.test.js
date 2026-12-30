import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../src/services/api.js", () => ({ api: { aiCommand: vi.fn() } }));
import { api } from "../src/services/api.js";
import { interpretCommand } from "../src/services/aiService.js";

const err = (status, message) => Object.assign(new Error(message), { status });
beforeEach(() => { api.aiCommand.mockReset(); });

describe("interpretCommand", () => {
  it("uses the server's AI actions and reply when a key is configured", async () => {
    api.aiCommand.mockResolvedValue({
      configured: true,
      reply: "Added a red circle.",
      actions: [{ type: "add_shape", shape: "circle", color: "red" }],
    });
    const res = await interpretCommand("draw a red circle");
    expect(res).toEqual({
      ok: true,
      source: "ai",
      reply: "Added a red circle.",
      actions: [{ type: "add_shape", shape: "circle", color: "#dc2626" }],
    });
  });

  it("supports conversational AI replies with zero actions", async () => {
    api.aiCommand.mockResolvedValue({
      configured: true,
      reply: "Here is an answer to your question.",
      actions: [],
    });
    const res = await interpretCommand("what is this document about?");
    expect(res).toEqual({
      ok: true,
      source: "ai",
      reply: "Here is an answer to your question.",
      actions: [],
    });
  });

  it("falls back to the built-in parser when the server has no AI key", async () => {
    api.aiCommand.mockResolvedValue({ configured: false });
    const res = await interpretCommand("add a triangle");
    expect(res.ok).toBe(true);
    expect(res.source).toBe("local");
    expect(res.actions).toEqual([{ type: "add_shape", shape: "triangle" }]);
  });

  it("handles research prompts locally when no AI key is set", async () => {
    api.aiCommand.mockResolvedValue({ configured: false });
    const res = await interpretCommand("Research cloud computing");
    expect(res.ok).toBe(true);
    expect(res.actions[0].type).toBe("insert_text");
    expect(res.actions[0].heading).toContain("Cloud computing");
  });

  it("handles font family commands locally", async () => {
    api.aiCommand.mockResolvedValue({ configured: false });
    const res = await interpretCommand("change font to Times New Roman for all text");
    expect(res.ok).toBe(true);
    expect(res.actions).toEqual([{ type: "set_font_family", font: "Times New Roman", target: "all" }]);
  });

  it("falls back when the server is unreachable or the AI service fails", async () => {
    for (const e of [err(0, "down"), err(502, "bad gateway"), err(503, "db")]) {
      api.aiCommand.mockRejectedValue(e);
      expect((await interpretCommand("center this")).source).toBe("local");
    }
  });

  it("shows rate-limit and session errors instead of silently falling back", async () => {
    api.aiCommand.mockRejectedValue(err(429, "Too many AI requests. Wait a minute."));
    expect(await interpretCommand("add a triangle")).toEqual({ ok: false, error: "Too many AI requests. Wait a minute." });
    api.aiCommand.mockRejectedValue(err(401, "Please sign in."));
    expect((await interpretCommand("add a triangle")).ok).toBe(false);
  });

  it("never trusts a malicious server reply", async () => {
    for (const actions of [
      [{ type: "eval", code: "x" }],
      [{ type: "add_shape", shape: "circle", color: "url(http://evil.test)" }],
      [{ type: "insert_table", rows: 999, cols: 999 }],
      Array(9).fill({ type: "undo" }),
    ]) {
      api.aiCommand.mockResolvedValue({ configured: true, reply: "ok", actions });
      expect((await interpretCommand("x")).ok).toBe(false);
    }
  });

  it("handles empty input and commands it does not understand", async () => {
    expect((await interpretCommand("   ")).ok).toBe(false);
    api.aiCommand.mockResolvedValue({ configured: false });
    expect((await interpretCommand("dance please")).error).toMatch(/did not catch/);
  });
});
