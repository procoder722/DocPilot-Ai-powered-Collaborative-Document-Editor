import { NodeSelection } from "@tiptap/pm/state";
import { ActionListSchema, ActionSchema } from "./schema.js";
import { DEFAULT_SHAPE_COLOR } from "./safe.js";

const MARK_COMMANDS = {
  bold: "toggleBold",
  italic: "toggleItalic",
  underline: "toggleUnderline",
  strike: "toggleStrike",
  code: "toggleCode",
};

const isShapeSelected = (state) =>
  state.selection instanceof NodeSelection && state.selection.node.type.name === "shape";

function currentBlockRange(state) {
  const { $from } = state.selection;
  return { from: $from.start(), to: $from.end() };
}

function firstHeadingRange(state) {
  let range = null;
  state.doc.descendants((node, pos) => {
    if (range) return false;
    if (node.type.name === "heading") {
      range = { from: pos + 1, to: pos + 1 + node.content.size };
      return false;
    }
    return true;
  });
  return range;
}

function fullDocRange(state) {
  const size = state.doc.content.size;
  return size > 2 ? { from: 1, to: size - 1 } : { from: 0, to: size };
}

function selectionOrBlock(state) {
  const { from, to, empty } = state.selection;
  return empty ? currentBlockRange(state) : { from, to };
}

function run(editor, action, ctx) {
  const { state } = editor;

  switch (action.type) {
    case "add_shape": {
      editor
        .chain()
        .focus()
        .command(({ tr, state: s }) => {
          const { selection } = s;
          const pos =
            selection instanceof NodeSelection || selection.$to.depth < 1
              ? selection.to
              : selection.$to.after(1);
          const node = s.schema.nodes.shape.create({
            shape: action.shape,
            color: action.color ?? DEFAULT_SHAPE_COLOR,
          });
          tr.insert(pos, node);
          tr.setSelection(NodeSelection.create(tr.doc, pos));
          tr.scrollIntoView();
          return true;
        })
        .run();
      return { ok: true };
    }

    case "align_block": {
      if (isShapeSelected(state)) {
        editor.chain().focus().updateAttributes("shape", { align: action.align }).run();
      } else {
        editor.chain().focus().setTextAlign(action.align).run();
      }
      return { ok: true };
    }

    case "set_text_color": {
      if (isShapeSelected(state)) {
        editor.chain().focus().updateAttributes("shape", { color: action.color }).run();
        return { ok: true };
      }
      let range;
      if (action.target === "first_heading") {
        range = firstHeadingRange(state);
        if (!range) return { ok: false, error: "There is no heading in the document." };
      } else if (action.target === "all") {
        range = fullDocRange(state);
      } else {
        range = selectionOrBlock(state);
      }
      editor.chain().focus().setTextSelection(range).setColor(action.color).run();
      return { ok: true };
    }

    case "set_font_family": {
      const range = action.target === "all" ? fullDocRange(state) : selectionOrBlock(state);
      editor.chain().focus().setTextSelection(range).setFontFamily(action.font).run();
      return { ok: true };
    }

    case "toggle_mark": {
      const range = selectionOrBlock(state);
      editor.chain().focus().setTextSelection(range)[MARK_COMMANDS[action.mark]]().run();
      return { ok: true };
    }

    case "set_block_type": {
      if (action.block === "heading") {
        editor.chain().focus().setHeading({ level: action.level ?? 1 }).run();
      } else {
        editor.chain().focus().setParagraph().run();
      }
      return { ok: true };
    }

    case "insert_table": {
      editor
        .chain()
        .focus()
        .insertTable({ rows: action.rows, cols: action.cols, withHeaderRow: true })
        .run();
      return { ok: true };
    }

    case "add_page": {
      const count = action.count ?? 1;
      const nodes = [];
      for (let i = 0; i < count; i++) {
        nodes.push({ type: "pageBreak", attrs: { label: `Page Break` } });
        if (i === count - 1 && action.heading) {
          nodes.push({
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: action.heading }],
          });
        }
        if (i === count - 1 && action.text) {
          const paras = action.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
          for (const p of paras) {
            nodes.push({ type: "paragraph", content: [{ type: "text", text: p }] });
          }
        } else {
          nodes.push({ type: "paragraph" });
        }
      }
      const endPos = editor.state.doc.content.size;
      editor.chain().focus().insertContentAt(endPos, nodes).focus("end").run();
      return { ok: true };
    }

    case "insert_text": {
      const nodes = [];
      if (action.newPage) {
        nodes.push({ type: "pageBreak", attrs: { label: "New Page" } });
      }
      if (action.heading) {
        nodes.push({
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: action.heading }],
        });
      }
      const paragraphs = action.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      for (const p of paragraphs) {
        nodes.push({
          type: "paragraph",
          content: [{ type: "text", text: p }],
        });
      }
      const endPos = editor.state.doc.content.size;
      editor.chain().focus().insertContentAt(endPos, nodes).focus("end").run();
      return { ok: true };
    }

    case "insert_list": {
      const listType = action.ordered ? "orderedList" : "bulletList";
      const listNode = {
        type: listType,
        content: action.items.map((item) => ({
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: item }] }],
        })),
      };
      const endPos = editor.state.doc.content.size;
      editor.chain().focus().insertContentAt(endPos, listNode).run();
      return { ok: true };
    }

    case "insert_quote": {
      const quoteNode = {
        type: "blockquote",
        content: [{ type: "paragraph", content: [{ type: "text", text: action.text }] }],
      };
      const endPos = editor.state.doc.content.size;
      editor.chain().focus().insertContentAt(endPos, quoteNode).run();
      return { ok: true };
    }

    case "insert_divider": {
      editor.chain().focus().setHorizontalRule().run();
      return { ok: true };
    }

    case "find_replace": {
      const needle = action.find;
      const replacement = action.replace;
      const matches = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text) {
          let idx = node.text.indexOf(needle);
          while (idx !== -1) {
            matches.push({ from: pos + idx, to: pos + idx + needle.length });
            idx = node.text.indexOf(needle, idx + needle.length);
          }
        }
      });
      if (matches.length === 0) {
        return { ok: false, error: `Could not find "${needle}" in the document.` };
      }
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          for (let i = matches.length - 1; i >= 0; i--) {
            tr.insertText(replacement, matches[i].from, matches[i].to);
          }
          return true;
        })
        .run();
      return { ok: true };
    }

    case "clear_document": {
      editor
        .chain()
        .focus()
        .setContent({
          type: "doc",
          content: [{ type: "paragraph" }],
        })
        .run();
      return { ok: true };
    }

    case "replace_document": {
      const content = action.blocks.map((b) => {
        if (b.type === "pageBreak") {
          return { type: "pageBreak", attrs: { label: b.text || "New Page" } };
        }
        if (b.type === "horizontalRule") {
          return { type: "horizontalRule" };
        }
        if (b.type === "blockquote") {
          return {
            type: "blockquote",
            content: [{ type: "paragraph", content: b.text ? [{ type: "text", text: b.text }] : [] }],
          };
        }
        if (b.type === "heading") {
          return {
            type: "heading",
            attrs: { level: b.level ?? 1 },
            content: b.text ? [{ type: "text", text: b.text }] : [],
          };
        }
        if (b.type === "bulletList" || b.type === "orderedList") {
          return {
            type: b.type,
            content: (b.items || []).map((item) => ({
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: item }] }],
            })),
          };
        }
        return {
          type: "paragraph",
          content: b.text ? [{ type: "text", text: b.text }] : [],
        };
      });
      editor.chain().focus().setContent({ type: "doc", content }).run();
      return { ok: true };
    }

    case "add_image": {
      if (typeof ctx.requestImage !== "function") {
        return { ok: false, error: "Image upload is not available here." };
      }
      ctx.requestImage();
      return { ok: true, pending: true };
    }

    case "delete_block": {
      const { selection } = state;
      if (selection instanceof NodeSelection) {
        editor.chain().focus().deleteSelection().run();
      } else if (selection.$from.depth >= 1) {
        const from = selection.$from.before(1);
        const to = selection.$from.after(1);
        editor.chain().focus().deleteRange({ from, to }).run();
      } else {
        return { ok: false, error: "Click the block you want to delete first." };
      }
      return { ok: true };
    }

    case "undo":
      editor.chain().focus().undo().run();
      return { ok: true };

    case "redo":
      editor.chain().focus().redo().run();
      return { ok: true };

    default:
      return { ok: false, error: "Unknown action." };
  }
}

export function applyActions(editor, rawActions, ctx = {}) {
  if (!editor || editor.isDestroyed) return { ok: false, error: "The editor is not ready yet." };

  const parsed = ActionListSchema.safeParse(rawActions);
  if (!parsed.success) {
    console.warn("Rejected actions:", parsed.error.issues);
    return { ok: false, error: "That command asks for something this editor does not allow." };
  }

  let pending = false;
  for (const action of parsed.data) {
    try {
      const result = run(editor, action, ctx);
      if (!result.ok) return result;
      pending = pending || Boolean(result.pending);
    } catch (err) {
      console.error("Action failed:", action, err);
      return { ok: false, error: "Something went wrong while applying that command." };
    }
  }
  return { ok: true, pending };
}

export function applyAction(editor, rawAction, ctx = {}) {
  const parsed = ActionSchema.safeParse(rawAction);
  if (!parsed.success) return { ok: false, error: "Invalid action." };
  return applyActions(editor, [parsed.data], ctx);
}
