import { z } from "zod";
import { safeColor, safeFont } from "./safe.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Include at least one letter and one number.");

export const registerSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), email, password }).strict();
export const loginSchema = z.object({ email, password: z.string().min(1).max(72) }).strict();

export const docCreateSchema = z.object({ title: z.string().trim().min(1).max(120).optional(), content: z.unknown().optional() }).strict();
export const docUpdateSchema = z.object({ title: z.string().trim().min(1).max(120).optional(), content: z.unknown().optional() }).strict()
  .refine((b) => b.title !== undefined || b.content !== undefined, "Nothing to update.");

export const shareInviteSchema = z.object({
  email,
  role: z.enum(["editor", "viewer"]).default("editor"),
}).strict();

export const shareRoleSchema = z.object({
  role: z.enum(["editor", "viewer"]),
}).strict();

export const shareLinkSchema = z.object({
  publicAccess: z.enum(["none", "viewer", "editor"]),
}).strict();

export const aiRequestSchema = z.object({
  command: z.string().trim().min(1).max(2000),
  docContext: z.string().max(15000).optional(),
  mode: z.enum(["command", "chat", "research"]).optional(),
}).strict();

const color = z.string().max(20).transform((v, ctx) => {
  const c = safeColor(v);
  if (!c) { ctx.addIssue({ code: "custom", message: "Unsupported colour" }); return z.NEVER; }
  return c;
});

const font = z.string().max(40).transform((v, ctx) => {
  const f = safeFont(v);
  if (!f) { ctx.addIssue({ code: "custom", message: "Unsupported font family" }); return z.NEVER; }
  return f;
});

const BlockSchema = z.object({
  type: z.enum(["heading", "paragraph", "bulletList", "orderedList", "blockquote", "pageBreak", "horizontalRule"]),
  level: z.number().int().min(1).max(3).optional(),
  text: z.string().max(5000).optional(),
  items: z.array(z.string().max(1500)).max(40).optional(),
}).strict();

const obj = (shape) => z.object(shape).strict();
export const ActionSchema = z.discriminatedUnion("type", [
  obj({ type: z.literal("add_shape"), shape: z.enum(["triangle", "rectangle", "circle"]), color: color.optional() }),
  obj({ type: z.literal("align_block"), align: z.enum(["left", "center", "right", "justify"]) }),
  obj({ type: z.literal("set_text_color"), color, target: z.enum(["current", "first_heading", "all"]).optional() }),
  obj({ type: z.literal("set_font_family"), font, target: z.enum(["current", "all"]).optional() }),
  obj({ type: z.literal("toggle_mark"), mark: z.enum(["bold", "italic", "underline", "strike", "code"]) }),
  obj({ type: z.literal("set_block_type"), block: z.enum(["paragraph", "heading"]), level: z.number().int().min(1).max(3).optional() }),
  obj({ type: z.literal("insert_table"), rows: z.number().int().min(1).max(12), cols: z.number().int().min(1).max(12) }),
  obj({ type: z.literal("insert_text"), text: z.string().min(1).max(10000), heading: z.string().max(200).optional(), newPage: z.boolean().optional() }),
  obj({ type: z.literal("add_page"), count: z.number().int().min(1).max(10).optional(), heading: z.string().max(200).optional(), text: z.string().max(8000).optional() }),
  obj({ type: z.literal("insert_list"), ordered: z.boolean().optional(), items: z.array(z.string().min(1).max(1000)).min(1).max(30) }),
  obj({ type: z.literal("insert_quote"), text: z.string().min(1).max(3000) }),
  obj({ type: z.literal("insert_divider") }),
  obj({ type: z.literal("find_replace"), find: z.string().min(1).max(500), replace: z.string().max(2000) }),
  obj({ type: z.literal("clear_document") }),
  obj({ type: z.literal("replace_document"), blocks: z.array(BlockSchema).min(1).max(60) }),
  obj({ type: z.literal("add_image") }),
  obj({ type: z.literal("delete_block") }),
  obj({ type: z.literal("undo") }),
  obj({ type: z.literal("redo") }),
]);
export const ActionListSchema = z.array(ActionSchema).max(12);
