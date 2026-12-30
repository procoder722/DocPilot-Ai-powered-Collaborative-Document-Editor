import { useCallback, useEffect, useRef, useState } from "react";
import EditorView from "./EditorView.jsx";
import ShareModal from "./editor/ShareModal.jsx";
import { api, getCollabWsUrl } from "./services/api.js";

const SAVE_DELAY_MS = 800;

function extractShareCode(rawInput) {
  const trimmed = String(rawInput || "").trim();
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const q = url.searchParams.get("join");
      if (q) return q.trim();
    }
  } catch {
    // not a URL, treat as direct code
  }
  return trimmed;
}

export default function Workspace({ user, onSignOut }) {
  const [docs, setDocs] = useState([]);
  const [current, setCurrent] = useState(null);
  const [title, setTitle] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saveState, setSaveState] = useState({ kind: "saved", text: "Saved" });

  // WebSocket real-time collaboration state
  const [wsConnected, setWsConnected] = useState(false);
  const [presence, setPresence] = useState([]);
  const [remoteSync, setRemoteSync] = useState({ content: null, version: 0 });
  const [shareOpen, setShareOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");

  const wsRef = useRef(null);
  const currentIdRef = useRef(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const started = useRef(false);

  useEffect(() => {
    currentIdRef.current = current?.id ?? null;
  }, [current?.id]);

  const handleFailure = useCallback(
    (err) => {
      if (err.status === 401) onSignOut();
    },
    [onSignOut]
  );

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const job = pending.current;
    if (!job) return true;
    pending.current = null;
    setSaveState({ kind: "saving", text: "Saving" });
    try {
      const { document } = await api.updateDoc(job.id, job.patch);
      setDocs((list) =>
        list.map((d) =>
          d.id === job.id ? { ...d, title: document.title, role: document.role, updatedAt: document.updatedAt } : d
        )
      );
      setSaveState({ kind: "saved", text: "Saved" });
      return true;
    } catch (err) {
      const newer = pending.current?.id === job.id ? pending.current.patch : {};
      pending.current = { id: job.id, patch: { ...job.patch, ...newer } };
      setSaveState({ kind: "error", text: `Not saved. ${err.message}` });
      handleFailure(err);
      return false;
    }
  }, [handleFailure]);

  const queueSave = useCallback(
    (id, patch) => {
      const prev = pending.current;
      pending.current = { id, patch: { ...(prev?.id === id ? prev.patch : {}), ...patch } };
      setSaveState({ kind: "saving", text: "Saving" });
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush]
  );

  const handleEditorChange = useCallback(
    (json) => {
      if (!current || current.role === "viewer") return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "doc_update", content: json }));
      }
      queueSave(current.id, { content: json });
    },
    [current, queueSave]
  );

  useEffect(() => {
    let alive = true;
    let reconnectTimer = null;

    function connectWs() {
      if (!alive || typeof WebSocket === "undefined") return;
      try {
        const ws = new WebSocket(getCollabWsUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          if (!alive) return;
          setWsConnected(true);
          if (currentIdRef.current) {
            ws.send(JSON.stringify({ type: "join", docId: currentIdRef.current }));
          }
        };

        ws.onmessage = (event) => {
          if (!alive) return;
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }
          if (msg.type === "presence") {
            setPresence(msg.users || []);
          } else if (msg.type === "doc_update" && msg.content) {
            setRemoteSync((prev) => ({ content: msg.content, version: prev.version + 1 }));
          } else if (msg.type === "title_update" && msg.title) {
            setTitle(msg.title);
            setDocs((list) =>
              list.map((d) => (d.id === currentIdRef.current ? { ...d, title: msg.title } : d))
            );
          } else if (msg.type === "role_updated" && msg.role) {
            setCurrent((prev) => (prev ? { ...prev, role: msg.role } : prev));
          } else if (msg.type === "access_revoked") {
            setLoadError("Your access to this document was revoked by the admin.");
            setCurrent(null);
            setPresence([]);
          }
        };

        ws.onclose = () => {
          if (!alive) return;
          setWsConnected(false);
          setPresence([]);
          reconnectTimer = setTimeout(connectWs, 3000);
        };
      } catch {
        // ignore
      }
    }

    connectWs();
    return () => {
      alive = false;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (current?.id && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "join", docId: current.id }));
    }
  }, [current?.id]);

  const open = useCallback(
    async (id) => {
      setLoadError("");
      setPresence([]);
      setRemoteSync({ content: null, version: 0 });
      try {
        const { document } = await api.getDoc(id);
        setCurrent(document);
        setTitle(document.title);
      } catch (err) {
        setLoadError(err.message);
        handleFailure(err);
      }
    },
    [handleFailure]
  );

  const create = useCallback(async () => {
    setLoadError("");
    try {
      const { document } = await api.createDoc();
      setDocs((list) => [
        { id: document.id, title: document.title, role: "admin", updatedAt: document.updatedAt },
        ...list,
      ]);
      setCurrent(document);
      setTitle(document.title);
    } catch (err) {
      setLoadError(err.message);
      handleFailure(err);
    }
  }, [handleFailure]);

  // Initial load: check if URL has ?join=<code> first so shareable links open directly!
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlJoinCode = params.get("join");
        const { documents } = await api.listDocs();
        setDocs(documents);

        if (urlJoinCode) {
          try {
            const { document } = await api.joinByCode(urlJoinCode.trim());
            // Clean the ?join param from address bar after joining
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, "", cleanUrl);

            setDocs((list) => {
              const exists = list.some((d) => d.id === document.id);
              return exists
                ? list.map((d) => (d.id === document.id ? { ...d, title: document.title, role: document.role } : d))
                : [{ id: document.id, title: document.title, role: document.role, updatedAt: document.updatedAt }, ...list];
            });
            setCurrent(document);
            setTitle(document.title);
            return;
          } catch (joinErr) {
            setLoadError(`Share link error: ${joinErr.message}`);
          }
        }

        if (documents.length) await open(documents[0].id);
        else await create();
      } catch (err) {
        setLoadError(err.message);
        handleFailure(err);
      }
    })();
  }, [open, create, handleFailure]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const switchTo = async (id) => {
    if (id === current?.id) return;
    await flush();
    await open(id);
  };

  const newDoc = async () => {
    await flush();
    await create();
  };

  const removeDoc = async () => {
    if (!current || current.role !== "admin") return;
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    pending.current = null;
    clearTimeout(timer.current);
    try {
      await api.deleteDoc(current.id);
      const rest = docs.filter((d) => d.id !== current.id);
      setDocs(rest);
      setCurrent(null);
      setSaveState({ kind: "saved", text: "Saved" });
      if (rest.length) await open(rest[0].id);
      else await create();
    } catch (err) {
      setLoadError(err.message);
      handleFailure(err);
    }
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    const code = extractShareCode(joinCode);
    if (!code) return;
    setJoinError("");
    try {
      await flush();
      const { document } = await api.joinByCode(code);
      setDocs((list) => {
        const exists = list.some((d) => d.id === document.id);
        return exists
          ? list.map((d) => (d.id === document.id ? { ...d, title: document.title, role: document.role } : d))
          : [{ id: document.id, title: document.title, role: document.role, updatedAt: document.updatedAt }, ...list];
      });
      setCurrent(document);
      setTitle(document.title);
      setJoinCode("");
      setJoinOpen(false);
    } catch (err) {
      setJoinError(err.message);
    }
  };

  const signOut = async () => {
    await flush();
    try {
      await api.logout();
    } catch {
      // ignore
    }
    onSignOut();
  };

  const onTitle = (e) => {
    const value = e.target.value;
    setTitle(value);
    if (current && current.role === "admin" && value.trim()) {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "title_update", title: value.trim() }));
      }
      queueSave(current.id, { title: value.trim() });
    }
  };

  const isAdmin = current?.role === "admin";
  const isViewer = current?.role === "viewer";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-wrap">
          <span className="wordmark">DocPilot</span>
          <span className={`ws-pill ${wsConnected ? "online" : "offline"}`} title="Real-time WebSocket status">
            {wsConnected ? "Live Sync" : "Offline"}
          </span>
        </div>

        <div className="doc-controls">
          <label className="sr-only" htmlFor="doc-select">Open document</label>
          <select
            id="doc-select"
            value={current?.id ?? ""}
            onChange={(e) => switchTo(e.target.value)}
            disabled={!docs.length}
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} {d.role && d.role !== "admin" ? `(${d.role})` : ""}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="doc-title">Document title</label>
          <input
            id="doc-title"
            className="title-input"
            value={title}
            onChange={onTitle}
            maxLength={120}
            placeholder="Title"
            disabled={!current || !isAdmin}
            title={!isAdmin ? "Only the admin can rename this document" : "Document title"}
          />

          <button type="button" className="ghost" onClick={newDoc}>
            New
          </button>
          <button type="button" className="ghost" onClick={() => { setJoinOpen((v) => !v); setJoinError(""); }}>
            Join Link / Code
          </button>
          <button
            type="button"
            className="primary share-btn"
            onClick={() => setShareOpen(true)}
            disabled={!current}
          >
            {isAdmin ? "Share & Access" : `Role: ${current?.role || "viewer"}`}
          </button>
          {isAdmin && (
            <button type="button" className="ghost danger" onClick={removeDoc} disabled={!current}>
              Delete
            </button>
          )}
        </div>

        <div className="account">
          {presence.length > 0 && (
            <div className="presence-bar" aria-label="Active collaborators">
              {presence.map((u) => (
                <span
                  key={u.id}
                  className="avatar-dot"
                  style={{ background: u.color }}
                  title={`${u.name} (${u.role})`}
                >
                  {(u.name || "?")[0].toUpperCase()}
                </span>
              ))}
            </div>
          )}

          <span className={`save ${saveState.kind}`} role="status">
            {isViewer ? "View only" : saveState.text}
          </span>
          <span className="who" title={user.email}>
            {user.name || user.email}
          </span>
          <button type="button" className="ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      {joinOpen && (
        <form className="join-bar" onSubmit={handleJoinSubmit}>
          <label htmlFor="join-code-input">
            <strong>Paste Share Link or Code:</strong>
          </label>
          <input
            id="join-code-input"
            type="text"
            placeholder="http://192.168.x.x:5173/?join=... or code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
          />
          <button type="submit" className="primary">
            Open Shared Doc
          </button>
          <button type="button" className="ghost" onClick={() => setJoinOpen(false)}>
            Cancel
          </button>
          {joinError && <span className="join-err">{joinError}</span>}
        </form>
      )}

      {loadError && <p className="banner" role="alert">{loadError}</p>}

      {current ? (
        <EditorView
          key={current.id}
          title={title}
          content={current.content}
          remoteContent={remoteSync.content}
          remoteVersion={remoteSync.version}
          role={current.role || "admin"}
          onChange={handleEditorChange}
        />
      ) : (
        !loadError && <div className="loading" role="status">Loading your documents</div>
      )}

      {shareOpen && current && (
        <ShareModal
          doc={current}
          currentUser={user}
          onClose={() => setShareOpen(false)}
          onDocUpdated={(updated) => setCurrent(updated)}
        />
      )}
    </div>
  );
}
