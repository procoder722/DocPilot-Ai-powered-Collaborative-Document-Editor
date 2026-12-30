import { Node, mergeAttributes } from "@tiptap/core";

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      label: {
        default: "New Page",
        parseHTML: (el) => el.getAttribute("data-label") || "New Page",
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const label = node.attrs?.label || "New Page";
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-page-break": "",
        "data-label": label,
        class: "doc-page-break",
        contenteditable: "false",
      }),
      ["span", { class: "doc-page-break-badge" }, `— ${label} —`],
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () =>
        this.editor
          .chain()
          .focus()
          .insertContent([
            { type: "pageBreak" },
            { type: "paragraph" },
          ])
          .run(),
    };
  },
});
