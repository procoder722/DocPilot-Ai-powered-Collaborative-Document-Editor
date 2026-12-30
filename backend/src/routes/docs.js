import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { Doc } from "../models/Document.js";
import { User } from "../models/User.js";
import { docCreateSchema, docUpdateSchema, shareInviteSchema, shareRoleSchema, shareLinkSchema } from "../schemas.js";
import { assertSafeContent } from "../safe.js";
import { requireAuth } from "../middleware/auth.js";
import { config } from "../config.js";

const STARTER = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Untitled document" }] },
    { type: "paragraph", content: [{ type: "text", text: "Start typing, collaborate in real time, or ask DocPilot AI in the assistant panel." }] },
  ],
};

export function resolveUserRole(doc, userId) {
  const uid = String(userId);
  if (String(doc.owner) === uid) return "admin";
  const collab = (doc.collaborators || []).find((c) => String(c.user) === uid);
  if (collab) return collab.role; // "editor" or "viewer"
  if (doc.publicAccess === "editor" || doc.publicAccess === "viewer") return doc.publicAccess;
  return null;
}

const view = (d, role = "admin") => ({
  id: String(d._id),
  title: d.title,
  content: d.content,
  role,
  ownerId: String(d.owner),
  collaborators: (d.collaborators || []).map((c) => ({
    userId: String(c.user),
    email: c.email,
    name: c.name,
    role: c.role,
  })),
  shareCode: d.shareCode || null,
  publicAccess: d.publicAccess || "none",
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const summary = (d, userId) => ({
  id: String(d._id),
  title: d.title,
  role: resolveUserRole(d, userId),
  updatedAt: d.updatedAt,
});

const bad = (res, msg) => res.status(400).json({ error: msg });

export const docsRouter = Router();
docsRouter.use(requireAuth);

docsRouter.param("id", (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return res.status(404).json({ error: "Document not found." });
  next();
});

// List documents owned by user OR shared with user
docsRouter.get("/", async (req, res) => {
  const docs = await Doc.find({
    $or: [{ owner: req.user._id }, { "collaborators.user": req.user._id }],
  })
    .select("title owner collaborators publicAccess updatedAt")
    .sort({ updatedAt: -1 })
    .limit(100);
  res.json({ documents: docs.map((d) => summary(d, req.user._id)) });
});

// Join a shared document using a share code
docsRouter.post("/join/:code", async (req, res) => {
  const code = String(req.params.code || "").trim();
  if (!/^[a-f0-9]{12,32}$/i.test(code)) return res.status(404).json({ error: "Invalid invite code." });
  const doc = await Doc.findOne({ shareCode: code });
  if (!doc || doc.publicAccess === "none") {
    return res.status(404).json({ error: "This share link is invalid or disabled." });
  }
  const existingRole = resolveUserRole(doc, req.user._id);
  if (String(doc.owner) !== String(req.user._id)) {
    const idx = doc.collaborators.findIndex((c) => String(c.user) === String(req.user._id));
    if (idx === -1) {
      doc.collaborators.push({
        user: req.user._id,
        email: req.user.email,
        name: req.user.name || "",
        role: doc.publicAccess,
      });
      await doc.save();
    } else if (existingRole === "viewer" && doc.publicAccess === "editor") {
      doc.collaborators[idx].role = "editor";
      await doc.save();
    }
  }
  const finalRole = resolveUserRole(doc, req.user._id);
  res.json({ document: view(doc, finalRole) });
});

docsRouter.post("/", async (req, res) => {
  const parsed = docCreateSchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input.");
  let content = STARTER;
  if (parsed.data.content !== undefined) {
    try { content = assertSafeContent(parsed.data.content); } catch (e) { return bad(res, e.message); }
  }
  if ((await Doc.countDocuments({ owner: req.user._id })) >= config.maxDocsPerUser) {
    return bad(res, `You can have up to ${config.maxDocsPerUser} documents.`);
  }
  const shareCode = crypto.randomBytes(8).toString("hex");
  const doc = await Doc.create({
    owner: req.user._id,
    title: parsed.data.title ?? "Untitled document",
    content,
    shareCode,
    publicAccess: "none",
  });
  res.status(201).json({ document: view(doc, "admin") });
});

docsRouter.get("/:id", async (req, res) => {
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  const role = resolveUserRole(doc, req.user._id);
  if (!role) return res.status(404).json({ error: "Document not found." });
  res.json({ document: view(doc, role) });
});

docsRouter.put("/:id", async (req, res) => {
  const parsed = docUpdateSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input.");
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  const role = resolveUserRole(doc, req.user._id);
  if (!role) return res.status(404).json({ error: "Document not found." });
  if (role === "viewer") {
    return res.status(403).json({ error: "View-only access. Ask the document admin for edit access." });
  }
  if (parsed.data.title !== undefined) {
    if (role !== "admin") return res.status(403).json({ error: "Only the document admin can rename this document." });
    doc.title = parsed.data.title;
  }
  if (parsed.data.content !== undefined) {
    try { doc.content = assertSafeContent(parsed.data.content); } catch (e) { return bad(res, e.message); }
  }
  await doc.save();
  res.json({ document: view(doc, role) });
});

docsRouter.delete("/:id", async (req, res) => {
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  if (String(doc.owner) !== String(req.user._id)) {
    return res.status(403).json({ error: "Only the document admin can delete this document." });
  }
  await Doc.deleteOne({ _id: doc._id });
  res.status(204).end();
});

// ---- Admin Access Control & Collaboration Endpoints ----

docsRouter.post("/:id/collaborators", async (req, res) => {
  const parsed = shareInviteSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid email or role.");
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  if (String(doc.owner) !== String(req.user._id)) {
    return res.status(403).json({ error: "Only the document admin can grant access." });
  }
  const targetUser = await User.findOne({ email: parsed.data.email });
  if (!targetUser) {
    return res.status(404).json({ error: "No DocPilot account found with that email. Ask them to register first." });
  }
  if (String(targetUser._id) === String(req.user._id)) {
    return bad(res, "You are already the admin of this document.");
  }
  const idx = doc.collaborators.findIndex((c) => String(c.user) === String(targetUser._id));
  if (idx >= 0) {
    doc.collaborators[idx].role = parsed.data.role;
  } else {
    doc.collaborators.push({
      user: targetUser._id,
      email: targetUser.email,
      name: targetUser.name || "",
      role: parsed.data.role,
    });
  }
  await doc.save();
  req.app.locals.broadcastAccessChange?.(String(doc._id), String(targetUser._id), parsed.data.role);
  res.json({ document: view(doc, "admin") });
});

docsRouter.put("/:id/collaborators/:userId", async (req, res) => {
  const parsed = shareRoleSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, "Invalid role.");
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  if (String(doc.owner) !== String(req.user._id)) {
    return res.status(403).json({ error: "Only the document admin can change permissions." });
  }
  const collab = doc.collaborators.find((c) => String(c.user) === req.params.userId);
  if (!collab) return res.status(404).json({ error: "Collaborator not found." });
  collab.role = parsed.data.role;
  await doc.save();
  req.app.locals.broadcastAccessChange?.(String(doc._id), req.params.userId, parsed.data.role);
  res.json({ document: view(doc, "admin") });
});

docsRouter.delete("/:id/collaborators/:userId", async (req, res) => {
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  if (String(doc.owner) !== String(req.user._id)) {
    return res.status(403).json({ error: "Only the document admin can revoke access." });
  }
  doc.collaborators = doc.collaborators.filter((c) => String(c.user) !== req.params.userId);
  await doc.save();
  req.app.locals.broadcastAccessChange?.(String(doc._id), req.params.userId, null);
  res.json({ document: view(doc, "admin") });
});

docsRouter.put("/:id/share-link", async (req, res) => {
  const parsed = shareLinkSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, "Invalid share setting.");
  const doc = await Doc.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  if (String(doc.owner) !== String(req.user._id)) {
    return res.status(403).json({ error: "Only the document admin can change link sharing." });
  }
  if (!doc.shareCode) doc.shareCode = crypto.randomBytes(8).toString("hex");
  doc.publicAccess = parsed.data.publicAccess;
  await doc.save();
  res.json({ document: view(doc, "admin") });
});
