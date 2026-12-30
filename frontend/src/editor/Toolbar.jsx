import { useEditorState } from "@tiptap/react";
import { FONT_FAMILIES, NAMED_COLORS } from "../actions/safe.js";

function Btn({ label, title, active, disabled, onClick }) {
  return (
    <button
      type="button"
      className={`tb-btn${active ? " is-active" : ""}`}
      aria-pressed={active === undefined ? undefined : active}
      aria-label={title ?? label}
      title={title ?? label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

const Group = ({ name, children }) => (
  <div className="tb-group" role="group" aria-label={name}>{children}</div>
);

export default function Toolbar({ editor, onAction, onExportDocx, onExportPdf, readOnly = false }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      let pageBreaks = 0;
      e.state.doc.descendants((node) => {
        if (node.type.name === "pageBreak") pageBreaks += 1;
      });
      const text = e.getText().trim();
      const words = text ? text.split(/\s+/).length : 0;
      return {
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        blockquote: e.isActive("blockquote"),
        p: e.isActive("paragraph"),
        h1: e.isActive("heading", { level: 1 }),
        h2: e.isActive("heading", { level: 2 }),
        h3: e.isActive("heading", { level: 3 }),
        bullet: e.isActive("bulletList"),
        ordered: e.isActive("orderedList"),
        left: e.isActive({ textAlign: "left" }),
        center: e.isActive({ textAlign: "center" }),
        right: e.isActive({ textAlign: "right" }),
        justify: e.isActive({ textAlign: "justify" }),
        fontFamily: e.getAttributes("textStyle")?.fontFamily || "",
        color: e.getAttributes("textStyle")?.color || "#111827",
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        pageCount: pageBreaks + 1,
        wordCount: words,
      };
    },
  });

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <Group name="History">
        <Btn label="Undo" disabled={readOnly || !s.canUndo} onClick={() => onAction({ type: "undo" })} />
        <Btn label="Redo" disabled={readOnly || !s.canRedo} onClick={() => onAction({ type: "redo" })} />
      </Group>

      <Group name="Pages">
        <Btn
          label="+ Page"
          title="Add a new page (Ctrl+Enter)"
          disabled={readOnly}
          onClick={() => onAction({ type: "add_page", count: 1 })}
        />
        <span className="tb-stat" title="Total pages and word count">
          {s.pageCount} {s.pageCount === 1 ? "page" : "pages"} · {s.wordCount} words
        </span>
      </Group>

      <Group name="Font & Color">
        <label className="sr-only" htmlFor="tb-font-select">Font family</label>
        <select
          id="tb-font-select"
          className="tb-select"
          title="Font family"
          disabled={readOnly}
          value={s.fontFamily}
          onChange={(e) => {
            if (e.target.value) onAction({ type: "set_font_family", font: e.target.value });
          }}
        >
          <option value="">Font...</option>
          {FONT_FAMILIES.map((f) => (
            <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
          ))}
        </select>

        <label className="tb-color-wrap" title="Text colour">
          <span className="sr-only">Text colour</span>
          <input
            type="color"
            className="tb-color-input"
            disabled={readOnly}
            value={s.color.startsWith("#") && s.color.length === 7 ? s.color : "#111827"}
            onChange={(e) => onAction({ type: "set_text_color", color: e.target.value })}
          />
        </label>

        <div className="tb-swatches" aria-label="Quick colours">
          {["black", "red", "blue", "green", "purple"].map((c) => (
            <button
              key={c}
              type="button"
              className="tb-swatch"
              title={`Colour: ${c}`}
              aria-label={`Colour ${c}`}
              disabled={readOnly}
              style={{ background: NAMED_COLORS[c] }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAction({ type: "set_text_color", color: c })}
            />
          ))}
        </div>
      </Group>

      <Group name="Text style">
        <Btn label="Text" title="Normal text" active={s.p} disabled={readOnly} onClick={() => onAction({ type: "set_block_type", block: "paragraph" })} />
        <Btn label="H1" title="Heading 1" active={s.h1} disabled={readOnly} onClick={() => onAction({ type: "set_block_type", block: "heading", level: 1 })} />
        <Btn label="H2" title="Heading 2" active={s.h2} disabled={readOnly} onClick={() => onAction({ type: "set_block_type", block: "heading", level: 2 })} />
        <Btn label="H3" title="Heading 3" active={s.h3} disabled={readOnly} onClick={() => onAction({ type: "set_block_type", block: "heading", level: 3 })} />
        <Btn label="Quote" title="Blockquote" active={s.blockquote} disabled={readOnly} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
      </Group>

      <Group name="Emphasis">
        <Btn label="Bold" active={s.bold} disabled={readOnly} onClick={() => onAction({ type: "toggle_mark", mark: "bold" })} />
        <Btn label="Italic" active={s.italic} disabled={readOnly} onClick={() => onAction({ type: "toggle_mark", mark: "italic" })} />
        <Btn label="Underline" active={s.underline} disabled={readOnly} onClick={() => onAction({ type: "toggle_mark", mark: "underline" })} />
        <Btn label="Strike" active={s.strike} disabled={readOnly} onClick={() => onAction({ type: "toggle_mark", mark: "strike" })} />
      </Group>

      <Group name="Lists">
        <Btn label="Bullets" active={s.bullet} disabled={readOnly} onClick={() => editor.chain().focus().toggleBulletList().run()} />
        <Btn label="Numbers" active={s.ordered} disabled={readOnly} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
      </Group>

      <Group name="Alignment">
        <Btn label="Left" title="Align left" active={s.left} disabled={readOnly} onClick={() => onAction({ type: "align_block", align: "left" })} />
        <Btn label="Center" title="Align center" active={s.center} disabled={readOnly} onClick={() => onAction({ type: "align_block", align: "center" })} />
        <Btn label="Right" title="Align right" active={s.right} disabled={readOnly} onClick={() => onAction({ type: "align_block", align: "right" })} />
        <Btn label="Justify" title="Justify" active={s.justify} disabled={readOnly} onClick={() => onAction({ type: "align_block", align: "justify" })} />
      </Group>

      <Group name="Insert">
        <Btn label="Divider" title="Insert horizontal divider" disabled={readOnly} onClick={() => onAction({ type: "insert_divider" })} />
        <Btn label="Triangle" title="Insert triangle" disabled={readOnly} onClick={() => onAction({ type: "add_shape", shape: "triangle" })} />
        <Btn label="Rectangle" title="Insert rectangle" disabled={readOnly} onClick={() => onAction({ type: "add_shape", shape: "rectangle" })} />
        <Btn label="Circle" title="Insert circle" disabled={readOnly} onClick={() => onAction({ type: "add_shape", shape: "circle" })} />
        <Btn label="Image" title="Insert image" disabled={readOnly} onClick={() => onAction({ type: "add_image" })} />
        <Btn label="Table" title="Insert 3 by 3 table" disabled={readOnly} onClick={() => onAction({ type: "insert_table", rows: 3, cols: 3 })} />
      </Group>

      <Group name="Export">
        <Btn label="Save .DOCX" title="Download as Word (.docx)" onClick={onExportDocx} />
        <Btn label="Save .PDF" title="Download as PDF (.pdf)" onClick={onExportPdf} />
      </Group>
    </div>
  );
}
