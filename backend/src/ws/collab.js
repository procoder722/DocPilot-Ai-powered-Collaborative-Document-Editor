import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { config, isAllowedOrigin } from "../config.js";
import { User } from "../models/User.js";
import { Doc } from "../models/Document.js";
import { resolveUserRole } from "../routes/docs.js";
import { assertSafeContent } from "../safe.js";

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

const COLORS = ["#2563eb", "#16a34a", "#dc2626", "#7c3aed", "#ea580c", "#0d9488", "#db2777"];
const pickColor = (id) => {
  let sum = 0;
  for (const ch of String(id)) sum += ch.charCodeAt(0);
  return COLORS[sum % COLORS.length];
};

export function attachCollabServer(httpServer, app) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 3 * 1024 * 1024 });
  const rooms = new Map();

  const send = (ws, payload) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const broadcastRoom = (docId, payload, exceptWs = null) => {
    const set = rooms.get(docId);
    if (!set) return;
    for (const client of set) {
      if (client !== exceptWs && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(payload));
      }
    }
  };

  const broadcastPresence = (docId) => {
    const set = rooms.get(docId);
    if (!set) return;
    const users = [];
    const seen = new Set();
    for (const client of set) {
      if (client.readyState === WebSocket.OPEN && client.user && !seen.has(client.user.id)) {
        seen.add(client.user.id);
        users.push({
          id: client.user.id,
          name: client.user.name || client.user.email,
          email: client.user.email,
          role: client.role,
          color: pickColor(client.user.id),
        });
      }
    }
    broadcastRoom(docId, { type: "presence", users });
  };

  app.locals.broadcastAccessChange = (docId, targetUserId, newRole) => {
    const set = rooms.get(docId);
    if (!set) return;
    for (const client of set) {
      if (client.user?.id === String(targetUserId)) {
        if (!newRole) {
          send(client, { type: "access_revoked" });
          client.close(4003, "Access revoked");
        } else {
          client.role = newRole;
          send(client, { type: "role_updated", role: newRole });
        }
      }
    }
    broadcastPresence(docId);
  };

  httpServer.on("upgrade", async (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      if (url.pathname !== "/ws/collab") {
        socket.destroy();
        return;
      }
      const origin = req.headers.origin;
      if (origin && !isAllowedOrigin(origin, config.clientOrigins)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }
      const cookies = parseCookies(req.headers.cookie || "");
      const token = cookies[config.cookieName];
      if (!token) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
      if (!mongoose.isValidObjectId(payload.sub)) throw new Error("Invalid subject");
      const user = await User.findById(payload.sub);
      if (!user) throw new Error("User not found");

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.user = { id: String(user._id), name: user.name || "", email: user.email };
        ws.docId = null;
        ws.role = null;
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
    }
  });

  wss.on("connection", (ws) => {
    const leaveCurrentRoom = () => {
      if (!ws.docId) return;
      const oldDocId = ws.docId;
      const set = rooms.get(oldDocId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) rooms.delete(oldDocId);
        else broadcastPresence(oldDocId);
      }
      ws.docId = null;
      ws.role = null;
    };

    ws.on("message", async (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "join") {
        const docId = String(msg.docId || "");
        if (!mongoose.isValidObjectId(docId)) {
          return send(ws, { type: "error", message: "Invalid document ID." });
        }
        const doc = await Doc.findById(docId);
        if (!doc) return send(ws, { type: "error", message: "Document not found." });
        const role = resolveUserRole(doc, ws.user.id);
        if (!role) return send(ws, { type: "error", message: "Access denied." });

        leaveCurrentRoom();
        ws.docId = docId;
        ws.role = role;
        if (!rooms.has(docId)) rooms.set(docId, new Set());
        rooms.get(docId).add(ws);

        send(ws, { type: "joined", docId, role, content: doc.content, title: doc.title });
        broadcastPresence(docId);
        return;
      }

      if (!ws.docId) return;

      if (msg.type === "doc_update") {
        if (ws.role !== "admin" && ws.role !== "editor") {
          return send(ws, { type: "error", message: "View-only access cannot broadcast edits." });
        }
        try {
          const safe = assertSafeContent(msg.content);
          broadcastRoom(
            ws.docId,
            {
              type: "doc_update",
              content: safe,
              senderId: ws.user.id,
              senderName: ws.user.name || ws.user.email,
              ts: Date.now(),
            },
            ws
          );
        } catch (err) {
          send(ws, { type: "error", message: err.message });
        }
        return;
      }

      if (msg.type === "title_update") {
        if (ws.role !== "admin") return;
        const title = typeof msg.title === "string" ? msg.title.trim().slice(0, 120) : "";
        if (!title) return;
        broadcastRoom(ws.docId, { type: "title_update", title, senderId: ws.user.id }, ws);
        return;
      }
    });

    ws.on("close", leaveCurrentRoom);
    ws.on("error", leaveCurrentRoom);
  });

  return wss;
}
