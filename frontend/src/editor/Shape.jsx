import { Node, mergeAttributes, ReactNodeViewRenderer, NodeViewWrapper } from "@tiptap/react";
import { SHAPES, ALIGNS, DEFAULT_SHAPE_COLOR, safeColor } from "../actions/safe.js";

// Defence in depth: even if a saved document or pasted HTML carries a bad value,
// the view only ever draws a whitelisted shape with a validated #hex fill.
function cleanAttrs(attrs) {
  return {
    shape: SHAPES.includes(attrs.shape) ? attrs.shape : "triangle",
    color: safeColor(attrs.color) ?? DEFAULT_SHAPE_COLOR,
    align: ALIGNS.includes(attrs.align) ? attrs.align : "left",
  };
}

const JUSTIFY = { left: "flex-start", justify: "flex-start", center: "center", right: "flex-end" };

function ShapeView({ node, selected }) {
  const { shape, color, align } = cleanAttrs(node.attrs);
  return (
    <NodeViewWrapper
      className={`shape-block${selected ? " is-selected" : ""}`}
      style={{ justifyContent: JUSTIFY[align] }}
      data-drag-handle
    >
      <svg width="120" height="120" viewBox="0 0 100 100" role="img" aria-label={`${shape} shape`}>
        {shape === "triangle" && <polygon points="50,10 92,90 8,90" fill={color} />}
        {shape === "rectangle" && <rect x="8" y="20" width="84" height="60" rx="3" fill={color} />}
        {shape === "circle" && <circle cx="50" cy="50" r="42" fill={color} />}
      </svg>
    </NodeViewWrapper>
  );
}

export const Shape = Node.create({
  name: "shape",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      shape: {
        default: "triangle",
        parseHTML: (el) => cleanAttrs({ shape: el.getAttribute("data-shape") }).shape,
      },
      color: {
        default: DEFAULT_SHAPE_COLOR,
        parseHTML: (el) => cleanAttrs({ color: el.getAttribute("data-color") }).color,
      },
      align: {
        default: "left",
        parseHTML: (el) => cleanAttrs({ align: el.getAttribute("data-align") }).align,
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-shape-block]" }];
  },

  // Only validated values are written out, so nothing unchecked reaches mergeAttributes.
  renderHTML({ node, HTMLAttributes }) {
    const a = cleanAttrs(node.attrs);
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-shape-block": "",
        "data-shape": a.shape,
        "data-color": a.color,
        "data-align": a.align,
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ShapeView);
  },
});
