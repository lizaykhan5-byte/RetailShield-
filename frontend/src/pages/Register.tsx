import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import AuthShell from "../components/AuthShell";
import { Alert, Icon, PasswordInput, PasswordStrength } from "../components/ui";

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", first_name: "", last_name: "", phone: "", password: "" });
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => { document.title = "Create account · RetailShield AI"; }, []);
  const set = (k: keyof typeof form) => (v: string) => setForm({ ...form, [k]: v });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (form.password !== confirm) return setError("The two passwords are not the same.");
    setLoading(true);
    try {
      const res = await fetch("/api/register/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = body.detail || Object.entries(body).map(([k, v]) => `${k.replace("_", " ")}: ${[v].flat().join(" ")}`).join(" | ");
        throw new Error(msg || "Registration failed.");
      }
      localStorage.setItem("token", body.token);
      localStorage.setItem("user", JSON.stringify(await api("me/")));
      navigate("/account");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h1>Create your account</h1>
      <p className="sub">Shop online from your nearest RetailShield branch.</p>
      {error && <Alert type="error">{error}</Alert>}
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label htmlFor="fn">First name</label><input id="fn" value={form.first_name} onChange={(e) => set("first_name")(e.target.value)} required autoFocus /></div>
          <div className="field"><label htmlFor="ln">Last name</label><input id="ln" value={form.last_name} onChange={(e) => set("last_name")(e.target.value)} /></div>
          <div className="field"><label htmlFor="un">Username</label><input id="un" value={form.username} onChange={(e) => set("username")(e.target.value)} autoComplete="username" required placeholder="e.g. ali_raza" /></div>
          <div className="field"><label htmlFor="ph">Phone</label><input id="ph" value={form.phone} onChange={(e) => set("phone")(e.target.value)} placeholder="0300-1234567" /></div>
          <div className="field full"><label htmlFor="em">Email</label><input id="em" type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} autoComplete="email" required /></div>
          <div className="field full"><label htmlFor="pw">Password</label><PasswordInput id="pw" value={form.password} onChange={set("password")} autoComplete="new-password" /><PasswordStrength password={form.password} /></div>
          <div className="field full"><label htmlFor="pw2">Confirm password</label><PasswordInput id="pw2" value={confirm} onChange={setConfirm} autoComplete="new-password" /></div>
        </div>
        <button type="submit" className="block" disabled={loading}>{loading ? <span className="spinner" /> : <Icon name="user" size={16} />} {loading ? "Creating..." : "Create account"}</button>
      </form>
      <p className="sub" style={{ textAlign: "center" }}>Already have an account? <Link to="/login">Sign in</Link></p>
    </AuthShell>
  );
}
