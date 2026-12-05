import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { Alert, Icon, PasswordInput, PasswordStrength } from "../components/ui";

export default function ResetPassword() {
  const { uid, token } = useParams();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("The two passwords are not the same.");
    setLoading(true);
    try {
      const res = await fetch("/api/password-reset/confirm/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, token, new_password: password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || [body.new_password].flat().join(" ") || "Reset failed.");
      setDone(body.detail);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <div className="stat-icon tone-success"><Icon name="lock" size={20} /></div>
      <h1>Choose a new password</h1>
      <p className="sub">This link works once and expires 30 minutes after it was sent.</p>
      {error && <Alert type="error">{error}</Alert>}
      {done ? (
        <>
          <Alert type="success">{done}</Alert>
          <Link to="/login"><button className="block">Go to sign in</button></Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label>New password</label>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordStrength password={password} />
          </div>
          <div className="field">
            <label>Repeat new password</label>
            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </div>
          <button type="submit" className="block" disabled={loading}>{loading ? "Saving..." : "Save new password"}</button>
          <Link to="/login" className="flex" style={{ justifyContent: "center" }}><Icon name="left" size={16} /> Back to sign in</Link>
        </form>
      )}
    </AuthShell>
  );
}
