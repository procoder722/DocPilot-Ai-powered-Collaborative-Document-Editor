import { useState } from "react";
import { MAX_COMMAND_LENGTH } from "../actions/safe.js";

const EXAMPLES = ["add a blue triangle", "center this", "make the heading red", "insert a 3x4 table"];

export default function CommandBar({ onRun, busy, status }) {
  const [text, setText] = useState("");

  const submit = async (value) => {
    if (busy || !value.trim()) return;
    const ok = await onRun(value);
    if (ok) setText("");
  };

  return (
    <div className="command" role="region" aria-label="AI commands">
      <div className="command-examples">
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" className="chip" disabled={busy} onClick={() => submit(ex)}>
            {ex}
          </button>
        ))}
      </div>
      <form
        className="command-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <label htmlFor="command-input" className="sr-only">Command</label>
        <input
          id="command-input"
          type="text"
          value={text}
          maxLength={MAX_COMMAND_LENGTH}
          autoComplete="off"
          spellCheck="false"
          placeholder="Tell the editor what to do"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" disabled={busy || !text.trim()}>
          {busy ? "Working" : "Run"}
        </button>
      </form>
      <p className={`command-status ${status.kind}`} role="status" aria-live="polite">
        {status.text}
      </p>
    </div>
  );
}
