import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import AuthShell from "../components/AuthShell";
import { Alert, Icon, PasswordInput } from "../components/ui";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "Sign in · RetailShield";
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/login/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || "Login failed.");
      localStorage.setItem("token", body.token);
      const me = await api("me/");
      localStorage.setItem("user", JSON.stringify(me));
      navigate("/dashboard");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <div>
        <h1>Welcome back</h1>
      </div>
      <p className="sub">Sign in with your username or email address.</p>
      {error && <Alert type="error">{error}</Alert>}
      <form className="stack" onSubmit={handleLogin}>
        <div className="field">
          <label htmlFor="user">Username or email</label>
          <input id="user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username"
            placeholder="Enter your username or email" required autoFocus />
        </div>
        <div className="field">
          <div className="row-between">
            <label htmlFor="pw">Password</label>
            <Link to="/forgot-password" style={{ fontSize: 13 }}>Forgot password?</Link>
          </div>
          <PasswordInput id="pw" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Enter your password" />
        </div>
        <button type="submit" className="block" disabled={loading}>
          {loading ? <span className="spinner" /> : <Icon name="lock" size={16} />} {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
      <p className="sub" style={{ textAlign: "center" }}>New customer? <Link to="/register">Create an account</Link></p>
      <Alert type="info">For your security, accounts are locked for 15 minutes after 5 failed attempts, and repeated attacks block the IP address. All sign-in activity is monitored.</Alert>
    </AuthShell>
  );
}
