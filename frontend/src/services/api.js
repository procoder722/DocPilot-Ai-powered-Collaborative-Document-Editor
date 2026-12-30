const BASE = (import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:4000`).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check that the backend is running.");
  }
  if (res.status === 204) return null;
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON reply
  }
  if (!res.ok) throw new ApiError(res.status, data?.error || `Request failed (${res.status}).`);
  return data;
}

export function getCollabWsUrl() {
  const url = new URL(BASE);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws/collab";
  return url.toString();
}

export const api = {
  health: () => request("/health"),
  register: (name, email, password) =>
    request("/auth/register", { method: "POST", body: { ...(name ? { name } : {}), email, password } }),
  login: (email, password) =>
    request("/auth/login", { method: "POST", body: { email, password } }),
  logout: () => request("/auth/logout", { method: "POST", body: {} }),
  me: () => request("/auth/me"),

  listDocs: () => request("/docs"),
  createDoc: (title) => request("/docs", { method: "POST", body: title ? { title } : {} }),
  getDoc: (id) => request(`/docs/${encodeURIComponent(id)}`),
  updateDoc: (id, patch) => request(`/docs/${encodeURIComponent(id)}`, { method: "PUT", body: patch }),
  deleteDoc: (id) => request(`/docs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Collaboration & Admin Access Control
  joinByCode: (code) => request(`/docs/join/${encodeURIComponent(code)}`, { method: "POST", body: {} }),
  addCollaborator: (docId, email, role) =>
    request(`/docs/${encodeURIComponent(docId)}/collaborators`, { method: "POST", body: { email, role } }),
  updateCollaboratorRole: (docId, userId, role) =>
    request(`/docs/${encodeURIComponent(docId)}/collaborators/${encodeURIComponent(userId)}`, { method: "PUT", body: { role } }),
  removeCollaborator: (docId, userId) =>
    request(`/docs/${encodeURIComponent(docId)}/collaborators/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  updateShareLink: (docId, publicAccess) =>
    request(`/docs/${encodeURIComponent(docId)}/share-link`, { method: "PUT", body: { publicAccess } }),

  // AI Chatbot & Research Assistant
  aiCommand: (command, docContext = "", mode = "chat") =>
    request("/ai/command", {
      method: "POST",
      body: {
        command,
        ...(docContext ? { docContext } : {}),
        ...(mode ? { mode } : {}),
      },
    }),
};
