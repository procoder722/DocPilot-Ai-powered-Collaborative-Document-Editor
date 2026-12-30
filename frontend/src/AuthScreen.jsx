import { useState } from "react";
import { api } from "./services/api.js";

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const register = mode === "register";

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = register ? await api.register(name.trim(), email.trim(), password) : await api.login(email.trim(), password);
      setPassword("");
      onAuth(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1 className="wordmark">DocPilot</h1>
        <p className="auth-lead">{register ? "Create your account" : "Sign in to your documents"}</p>

        {register && (
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
            maxLength={72}
            required
          />
        </label>
        {register && <p className="hint">At least 8 characters, with a letter and a number.</p>}

        <p className="auth-error" role="alert">{error}</p>

        <button type="submit" className="primary" disabled={busy || !email.trim() || !password}>
          {busy ? "Please wait" : register ? "Create account" : "Sign in"}
        </button>
        <button type="button" className="link" onClick={() => { setMode(register ? "login" : "register"); setError(""); }}>
          {register ? "I already have an account" : "Create a new account"}
        </button>
      </form>
    </main>
  );
}
