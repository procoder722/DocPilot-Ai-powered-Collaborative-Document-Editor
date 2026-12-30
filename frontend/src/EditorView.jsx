import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { extensions } from "./editor/extensions.js";
import Toolbar from "./editor/Toolbar.jsx";
import ChatAssistant from "./editor/ChatAssistant.jsx";
import { applyActions } from "./actions/applyAction.js";
import { interpretCommand } from "./services/aiService.js";
import { validateImageFile, readImageAsDataUrl, altFromName } from "./utils/imageFile.js";
import { exportToDocx, exportToPdf } from "./utils/exportDoc.js";

export default function EditorView({
  title,
  content,
  remoteContent,
  remoteVersion,
  role = "admin",
  onChange,
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ kind: "info", text: "" });
  const fileInput = useRef(null);
  const applyingRemote = useRef(false);
  const readOnly = role === "viewer";

  const editor = useEditor({
    extensions,
    content,
    editable: !readOnly,
    editorProps: {
      attributes: {
        class: "doc-body",
        "aria-label": "Document",
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: e }) => {
      if (applyingRemote.current) return;
      onChange?.(e.getJSON());
    },
  });

  // Update editable state if admin changes user's role live
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.setEditable(!readOnly);
    }
  }, [editor, readOnly]);

  // Apply incoming WebSocket document updates from collaborators
  useEffect(() => {
    if (!editor || editor.isDestroyed || !remoteContent || !remoteVersion) return;
    const currentStr = JSON.stringify(editor.getJSON());
    const incomingStr = JSON.stringify(remoteContent);
    if (currentStr === incomingStr) return;

    applyingRemote.current = true;
    try {
      const { from, to } = editor.state.selection;
      editor.commands.setContent(remoteContent, false);
      const maxPos = editor.state.doc.content.size;
      if (from <= maxPos && to <= maxPos) {
        editor.commands.setTextSelection({ from, to });
      }
    } finally {
      applyingRemote.current = false;
    }
  }, [editor, remoteContent, remoteVersion]);

  const requestImage = useCallback(() => fileInput.current?.click(), []);

  const runActions = useCallback(
    (actions) => {
      if (readOnly) {
        setStatus({ kind: "error", text: "View-only access." });
        return false;
      }
      if (!actions || actions.length === 0) return true;
      const result = applyActions(editor, actions, { requestImage });
      if (!result.ok) setStatus({ kind: "error", text: result.error });
      else if (result.pending) setStatus({ kind: "info", text: "Choose an image to insert." });
      else setStatus({ kind: "ok", text: "Done" });
      return result.ok;
    },
    [editor, requestImage, readOnly]
  );

  const handleChatSend = useCallback(
    async (text, mode = "chat") => {
      if (readOnly) {
        return { ok: false, error: "View-only access. Ask the admin for edit permissions." };
      }
      setBusy(true);
      setStatus({ kind: "info", text: "AI working..." });
      try {
        const docContext = editor ? editor.getText().slice(0, 8000) : "";
        const res = await interpretCommand(text, { docContext, mode });
        if (!res.ok) {
          setStatus({ kind: "error", text: res.error });
          return { ok: false, error: res.error };
        }
        const applied = runActions(res.actions);
        if (!applied) {
          return { ok: false, error: "Failed to apply changes to the document." };
        }
        return {
          ok: true,
          reply: res.reply,
          actionsCount: res.actions.length,
        };
      } finally {
        setBusy(false);
      }
    },
    [editor, readOnly, runActions]
  );

  const onFileChosen = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editor || readOnly) return;
    const problem = validateImageFile(file);
    if (problem) return setStatus({ kind: "error", text: problem });
    try {
      const src = await readImageAsDataUrl(file);
      editor.chain().focus().setImage({ src, alt: altFromName(file.name) }).run();
      setStatus({ kind: "ok", text: "Image inserted" });
    } catch (err) {
      setStatus({ kind: "error", text: err.message });
    }
  };

  const handleExportDocx = async () => {
    if (!editor) return;
    try {
      await exportToDocx(title, editor.getJSON());
      setStatus({ kind: "ok", text: "Downloaded .DOCX" });
    } catch (err) {
      setStatus({ kind: "error", text: `DOCX export failed: ${err.message}` });
    }
  };

  const handleExportPdf = async () => {
    if (!editor) return;
    try {
      await exportToPdf(title, editor.getJSON());
      setStatus({ kind: "ok", text: "Downloaded .PDF" });
    } catch (err) {
      setStatus({ kind: "error", text: `PDF export failed: ${err.message}` });
    }
  };

  if (!editor) return <div className="loading" role="status">Loading editor</div>;

  return (
    <>
      <Toolbar
        editor={editor}
        readOnly={readOnly}
        onAction={(action) => runActions([action])}
        onExportDocx={handleExportDocx}
        onExportPdf={handleExportPdf}
      />

      {status.text && (
        <div className={`status-strip ${status.kind}`} role="status" aria-live="polite">
          {status.text}
        </div>
      )}

      <div className="editor-layout">
        <main className="workspace">
          <article className="paper">
            <EditorContent editor={editor} />
          </article>
        </main>

        <ChatAssistant onSend={handleChatSend} busy={busy} readOnly={readOnly} />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onFileChosen}
      />
    </>
  );
}
