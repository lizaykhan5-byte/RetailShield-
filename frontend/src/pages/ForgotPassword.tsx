import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { Alert, Icon } from "../components/ui";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/password-reset/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "Please try again later.");
      setSent(body.detail);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <div className="stat-icon tone-primary"><Icon name="key" size={20} /></div>
      <h1>Forgot your password?</h1>
      <p className="sub">Type the email of your account. We will send you a link to choose a new password.</p>
      {error && <Alert type="error">{error}</Alert>}
      {sent ? (
        <>
          <Alert type="success">{sent}</Alert>
          <p className="hint">Demo: emails are saved as files in the <b>RetailShield\sent_emails</b> folder. Open the newest file and copy the link.</p>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" required autoFocus />
          </div>
          <button type="submit" className="block" disabled={loading}>
            {loading ? <span className="spinner" /> : <Icon name="mail" size={16} />} Send reset link
          </button>
        </form>
      )}
      <Link to="/login" className="flex" style={{ justifyContent: "center" }}><Icon name="left" size={16} /> Back to sign in</Link>
    </AuthShell>
  );
}
