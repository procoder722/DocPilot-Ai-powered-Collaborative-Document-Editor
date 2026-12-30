import { useEffect, useRef, useState } from "react";
import { MAX_COMMAND_LENGTH } from "../actions/safe.js";

const QUICK_PROMPTS = [
  { label: "+ Extra Page", prompt: "Add a new page titled Section 2" },
  { label: "Research Topic", prompt: "Research cloud computing architecture on a new page" },
  { label: "Times New Roman", prompt: "Can you change everything to Times New Roman?" },
  { label: "Heading Blue", prompt: "Please make the main heading blue" },
  { label: "3x3 Table", prompt: "Insert a 3x3 comparison table" },
];

export default function ChatAssistant({ onSend, busy, readOnly = false }) {
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState("chat");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! Just tell me naturally what you want to do — add extra pages, research a topic onto a new page, change fonts or text colors, add tables/lists/quotes/shapes, or find & replace text.",
      actionsCount: 0,
    },
  ]);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  const submitMessage = async (rawText, overrideMode = mode) => {
    const trimmed = String(rawText ?? "").trim();
    if (!trimmed || busy) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      mode: overrideMode,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    const promptToRun =
      overrideMode === "research" && !/^research\b/i.test(trimmed)
        ? `Research ${trimmed}`
        : trimmed;

    const res = await onSend(promptToRun, overrideMode);
    const botMsg = {
      id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: "assistant",
      text: res.ok ? res.reply || "Done." : res.error || "Could not complete request.",
      error: !res.ok,
      actionsCount: res.ok ? res.actionsCount || 0 : 0,
    };
    setMessages((prev) => [...prev, botMsg]);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="chat-fab"
        onClick={() => setOpen(true)}
        aria-label="Open DocPilot AI Chatbot"
      >
        DocPilot AI Chat
      </button>
    );
  }

  return (
    <aside className="chat-panel" role="region" aria-label="DocPilot AI Assistant">
      <div className="chat-header">
        <div>
          <strong>DocPilot AI</strong>
          <span className="chat-badge">{mode === "research" ? "Research Mode" : "Natural Copilot"}</span>
        </div>
        <button
          type="button"
          className="chat-min-btn"
          onClick={() => setOpen(false)}
          title="Minimize assistant"
          aria-label="Minimize assistant"
        >
          —
        </button>
      </div>

      <div className="chat-modes" role="tablist" aria-label="Assistant mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "chat"}
          className={`chat-mode-btn${mode === "chat" ? " active" : ""}`}
          onClick={() => setMode("chat")}
        >
          Chat & Edit
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "research"}
          className={`chat-mode-btn${mode === "research" ? " active" : ""}`}
          onClick={() => setMode("research")}
        >
          Research & Draft
        </button>
      </div>

      <div className="chat-messages">
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.role}${m.error ? " is-error" : ""}`}>
            <div className="chat-bubble">
              <p>{m.text}</p>
              {m.actionsCount > 0 && (
                <span className="chat-action-pill">
                  Applied {m.actionsCount} document edit{m.actionsCount > 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="chat-msg assistant">
            <div className="chat-bubble typing">Thinking & updating document...</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-chips">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            className="chat-chip"
            disabled={busy || readOnly}
            onClick={() => submitMessage(q.prompt, q.label === "Research Topic" ? "research" : "chat")}
          >
            {q.label}
          </button>
        ))}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitMessage(input, mode);
        }}
      >
        <label htmlFor="chat-assistant-input" className="sr-only">
          Message DocPilot AI
        </label>
        <input
          id="chat-assistant-input"
          type="text"
          value={input}
          maxLength={MAX_COMMAND_LENGTH}
          disabled={busy || readOnly}
          placeholder={
            readOnly
              ? "View-only access (editing disabled)"
              : mode === "research"
              ? "What topic should I research & draft?"
              : "Tell me naturally what to write, add, or format..."
          }
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" disabled={busy || readOnly || !input.trim()}>
          {busy ? "..." : "Send"}
        </button>
      </form>
    </aside>
  );
}
