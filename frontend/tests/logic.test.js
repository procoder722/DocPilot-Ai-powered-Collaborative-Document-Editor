import { describe, it, expect } from "vitest";
import { ActionSchema, ActionListSchema } from "../src/actions/schema.js";
import { parseCommand } from "../src/actions/parseCommand.js";
import { safeColor, cleanCommand, MAX_COMMAND_LENGTH } from "../src/actions/safe.js";
import { validateImageFile } from "../src/utils/imageFile.js";

describe("safeColor", () => {
  it("accepts hex and basic names", () => {
    expect(safeColor("#FF0000")).toBe("#ff0000");
    expect(safeColor("#abc")).toBe("#abc");
    expect(safeColor("Blue")).toBe("#2563eb");
  });
  it("rejects anything that is not a plain colour", () => {
    for (const bad of ["url(http://evil.test/x)", "red;background:url(x)", "var(--x)", "javascript:alert(1)", "#12", "", null, 5, {}]) {
      expect(safeColor(bad)).toBeNull();
    }
  });
});

describe("ActionSchema", () => {
  it("accepts valid actions and normalises colours", () => {
    expect(ActionSchema.parse({ type: "add_shape", shape: "triangle", color: "red" }).color).toBe("#dc2626");
  });
  it("rejects unknown actions, unknown keys and out-of-range values", () => {
    const bad = [
      { type: "run_script", code: "alert(1)" },
      { type: "add_shape", shape: "star" },
      { type: "add_shape", shape: "circle", onclick: "x" },
      { type: "add_shape", shape: "circle", color: "url(http://evil.test)" },
      { type: "insert_table", rows: 5000, cols: 5000 },
      { type: "insert_table", rows: 0, cols: 3 },
      { type: "set_block_type", block: "heading", level: 9 },
      { type: "toggle_mark", mark: "link" },
      { type: "align_block", align: "diagonal" },
    ];
    for (const a of bad) expect(ActionSchema.safeParse(a).success).toBe(false);
  });
  it("caps the number of actions per command", () => {
    const one = { type: "undo" };
    expect(ActionListSchema.safeParse(Array(5).fill(one)).success).toBe(true);
    expect(ActionListSchema.safeParse(Array(6).fill(one)).success).toBe(false);
    expect(ActionListSchema.safeParse([]).success).toBe(false);
  });
});

describe("cleanCommand", () => {
  it("strips control characters and caps length", () => {
    expect(cleanCommand("add\u0000 a\n\ttriangle")).toBe("add a triangle");
    expect(cleanCommand("a".repeat(5000)).length).toBe(MAX_COMMAND_LENGTH);
    expect(cleanCommand(undefined)).toBe("");
  });
});

describe("parseCommand", () => {
  const one = (t) => parseCommand(t)?.[0];
  it("adds shapes", () => {
    expect(one("add triangle")).toEqual({ type: "add_shape", shape: "triangle" });
    expect(one("Draw a blue circle")).toEqual({ type: "add_shape", shape: "circle", color: "blue" });
    expect(one("insert a square")).toEqual({ type: "add_shape", shape: "rectangle" });
  });
  it("aligns", () => {
    expect(one("center this")).toEqual({ type: "align_block", align: "center" });
    expect(one("justify the paragraph")).toEqual({ type: "align_block", align: "justify" });
    expect(one("right align it")).toEqual({ type: "align_block", align: "right" });
  });
  it("colours text and targets the heading", () => {
    expect(one("make the heading blue")).toEqual({ type: "set_text_color", color: "blue", target: "first_heading" });
    expect(one("make this red")).toEqual({ type: "set_text_color", color: "red" });
  });
  it("handles tables with sizes", () => {
    expect(one("insert a table with 3 columns")).toEqual({ type: "insert_table", rows: 3, cols: 3 });
    expect(one("insert a table with 2 rows and 5 columns")).toEqual({ type: "insert_table", rows: 2, cols: 5 });
    expect(one("add a 4x6 table")).toEqual({ type: "insert_table", rows: 4, cols: 6 });
  });
  it("handles headings, marks, images, delete, undo", () => {
    expect(one("make this a heading")).toEqual({ type: "set_block_type", block: "heading", level: 1 });
    expect(one("make this heading 2")).toEqual({ type: "set_block_type", block: "heading", level: 2 });
    expect(one("make it bold")).toEqual({ type: "toggle_mark", mark: "bold" });
    expect(one("add an image")).toEqual({ type: "add_image" });
    expect(one("delete this")).toEqual({ type: "delete_block" });
    expect(one("undo")).toEqual({ type: "undo" });
  });
  it("splits multi-step commands only when every part is understood", () => {
    expect(parseCommand("add a triangle and center it")).toEqual([
      { type: "add_shape", shape: "triangle" },
      { type: "align_block", align: "center" },
    ]);
    expect(parseCommand("add a triangle and then make it red").length).toBe(2);
  });
  it("returns null for nonsense", () => {
    expect(parseCommand("")).toBeNull();
    expect(parseCommand("what is the weather")).toBeNull();
  });
  it("every parsed action passes the schema", () => {
    const samples = ["add triangle", "center this", "make the heading blue", "add a 3x3 table", "make it bold", "add an image", "delete this", "undo", "make this heading 3"];
    for (const s of samples) expect(ActionListSchema.safeParse(parseCommand(s)).success).toBe(true);
  });
});

describe("validateImageFile", () => {
  it("allows small raster images only", () => {
    expect(validateImageFile({ type: "image/png", size: 100 })).toBeNull();
    expect(validateImageFile({ type: "image/svg+xml", size: 100 })).not.toBeNull();
    expect(validateImageFile({ type: "text/html", size: 100 })).not.toBeNull();
    expect(validateImageFile({ type: "image/png", size: 5 * 1024 * 1024 })).not.toBeNull();
    expect(validateImageFile(undefined)).not.toBeNull();
  });
});
