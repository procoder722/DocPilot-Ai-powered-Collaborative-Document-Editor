import { useEffect, useState } from "react";
import { api } from "../services/api.js";

export default function ShareModal({ doc, currentUser, onClose, onDocUpdated }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copiedType, setCopiedType] = useState("");
  const [lanIp, setLanIp] = useState("");

  const isAdmin = doc.role === "admin";

  useEffect(() => {
    let alive = true;
    api
      .health?.()
      ?.then((res) => {
        if (alive && res?.lanIp) setLanIp(res.lanIp);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const inviteUser = async (e) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.addCollaborator(doc.id, email.trim(), role);
      onDocUpdated(res.document);
      setEmail("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (userId, newRole) => {
    setError("");
    try {
      const res = await api.updateCollaboratorRole(doc.id, userId, newRole);
      onDocUpdated(res.document);
    } catch (err) {
      setError(err.message);
    }
  };

  const revokeUser = async (userId) => {
    setError("");
    try {
      const res = await api.removeCollaborator(doc.id, userId);
      onDocUpdated(res.document);
    } catch (err) {
      setError(err.message);
    }
  };

  const changePublicAccess = async (publicAccess) => {
    setError("");
    try {
      const res = await api.updateShareLink(doc.id, publicAccess);
      onDocUpdated(res.document);
    } catch (err) {
      setError(err.message);
    }
  };

  const port = window.location.port ? `:${window.location.port}` : "";
  const localShareUrl = doc.shareCode
    ? `${window.location.protocol}//${window.location.hostname}${port}/?join=${doc.shareCode}`
    : "";
  const networkShareUrl =
    doc.shareCode && lanIp && lanIp !== "127.0.0.1"
      ? `${window.location.protocol}//${lanIp}${port}/?join=${doc.shareCode}`
      : "";

  const copyText = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedType(label);
    setTimeout(() => setCopiedType(""), 2000);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share & Access Control">
      <div className="modal-card">
        <div className="modal-head">
          <h2>Share & Access Control</h2>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="modal-sub">
          Your role: <strong className="role-tag">{doc.role.toUpperCase()}</strong>
        </p>

        {error && <p className="auth-error" role="alert">{error}</p>}

        {isAdmin ? (
          <>
            <form className="share-invite-form" onSubmit={inviteUser}>
              <input
                type="email"
                placeholder="Collaborator email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access role">
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button type="submit" className="primary" disabled={busy || !email.trim()}>
                {busy ? "Granting..." : "Grant Access"}
              </button>
            </form>

            <div className="share-link-box">
              <div className="share-link-row">
                <label htmlFor="public-access-select">
                  <strong>Shareable Link Access:</strong>
                </label>
                <select
                  id="public-access-select"
                  value={doc.publicAccess || "none"}
                  onChange={(e) => changePublicAccess(e.target.value)}
                >
                  <option value="none">Disabled (Invite only)</option>
                  <option value="viewer">Anyone with link can view</option>
                  <option value="editor">Anyone with link can edit</option>
                </select>
              </div>

              {doc.publicAccess !== "none" && doc.shareCode && (
                <div className="share-links-stack">
                  <div className="share-code-display">
                    <input type="text" readOnly value={localShareUrl} aria-label="Localhost share link" />
                    <button type="button" className="ghost" onClick={() => copyText(localShareUrl, "local")}>
                      {copiedType === "local" ? "Copied!" : "Copy Local Link"}
                    </button>
                  </div>
                  {networkShareUrl && networkShareUrl !== localShareUrl && (
                    <div className="share-code-display">
                      <input type="text" readOnly value={networkShareUrl} aria-label="Other laptop LAN share link" />
                      <button type="button" className="ghost" onClick={() => copyText(networkShareUrl, "lan")}>
                        {copiedType === "lan" ? "Copied!" : "Copy LAN Link"}
                      </button>
                    </div>
                  )}
                  <div className="share-code-display">
                    <code>Code: {doc.shareCode}</code>
                    <button type="button" className="ghost" onClick={() => copyText(doc.shareCode, "code")}>
                      {copiedType === "code" ? "Copied!" : "Copy Code"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="hint">Only the document admin can invite collaborators or modify permissions.</p>
        )}

        <div className="collab-list">
          <h3>People with access</h3>
          <div className="collab-row">
            <span>
              {currentUser.name || currentUser.email} {isAdmin ? "(You)" : ""}
            </span>
            <span className="role-pill admin">{isAdmin ? "Admin (Owner)" : "Admin"}</span>
          </div>
          {(doc.collaborators || []).map((c) => (
            <div key={c.userId} className="collab-row">
              <div>
                <strong>{c.name || c.email}</strong>
                {c.name && <div className="collab-email">{c.email}</div>}
              </div>
              {isAdmin ? (
                <div className="collab-actions">
                  <select
                    value={c.role}
                    onChange={(e) => changeRole(c.userId, e.target.value)}
                    aria-label={`Role for ${c.email}`}
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    type="button"
                    className="ghost danger"
                    onClick={() => revokeUser(c.userId)}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <span className="role-pill">{c.role}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
