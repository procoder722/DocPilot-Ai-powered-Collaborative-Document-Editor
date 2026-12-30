import { useEffect, useState } from "react";
import AuthScreen from "./AuthScreen.jsx";
import Workspace from "./Workspace.jsx";
import { api } from "./services/api.js";

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [serverDown, setServerDown] = useState("");

  // If the browser still has a valid session cookie, go straight to the documents.
  useEffect(() => {
    let alive = true;
    api
      .me()
      .then((res) => alive && setUser(res.user))
      .catch((err) => alive && err.status !== 401 && setServerDown(err.message))
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, []);

  if (checking) return <div className="loading" role="status">Loading</div>;
  if (user) return <Workspace user={user} onSignOut={() => setUser(null)} />;
  return (
    <>
      {serverDown && <p className="banner" role="alert">{serverDown}</p>}
      <AuthScreen onAuth={setUser} />
    </>
  );
}
