import { useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, roleLabel } from "../api";
import { Icon, Messages, PageHeader, PasswordInput, PasswordStrength, initials } from "../components/ui";

export default function Profile() {
  const [user, setUser] = useState(currentUser());
  const [form, setForm] = useState({ first_name: user.first_name ?? "", last_name: user.last_name ?? "", email: user.email ?? "" });
  const [pw, setPw] = useState({ old: "", new1: "", new2: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("profile/", { method: "PATCH", body: JSON.stringify(form) });
      const me = await api("me/");
      localStorage.setItem("user", JSON.stringify(me));
      setUser(me);
      setMessage("Profile saved.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (pw.new1 !== pw.new2) return setError("The two new passwords are not the same.");
    try {
      const res = await api("change-password/", { method: "POST", body: JSON.stringify({ old_password: pw.old, new_password: pw.new1 }) });
      localStorage.setItem("token", res.token);
      setPw({ old: "", new1: "", new2: "" });
      setMessage("Password changed. You were logged out on every other device.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack">
      <PageHeader title="My profile" subtitle="Your details and password. Your role and branch can only be changed by an admin." />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      <div className="card card-body flex wrap" style={{ gap: 16 }}>
        <div className="avatar lg">{initials(user.first_name, user.last_name, user.username)}</div>
        <div>
          <h2>{user.first_name ? `${user.first_name} ${user.last_name}` : user.username}</h2>
          <div className="flex wrap" style={{ marginTop: 6 }}>
            <span className="badge plain primary">{roleLabel[user.role]}</span>
            <span className="badge plain neutral">{user.branch}</span>
            <span className="muted">@{user.username}</span>
          </div>
        </div>
      </div>
      <div className="grid cols-2">
        <form className="card" onSubmit={saveProfile}>
          <div className="card-header"><div><h2>Personal details</h2><p>Your email can be used to sign in and to reset your password.</p></div></div>
          <div className="card-body form-grid">
            <div className="field"><label>First name</label><input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
            <div className="field"><label>Last name</label><input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></div>
            <div className="field full"><label>Email</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="full"><button type="submit"><Icon name="check" size={16} /> Save details</button></div>
          </div>
        </form>
        <form className="card" onSubmit={changePassword}>
          <div className="card-header"><div><h2>Change password</h2><p>You need your current password. Other devices will be logged out.</p></div></div>
          <div className="card-body stack">
            <div className="field"><label>Current password</label><PasswordInput value={pw.old} onChange={(v) => setPw({ ...pw, old: v })} autoComplete="current-password" /></div>
            <div className="field"><label>New password</label><PasswordInput value={pw.new1} onChange={(v) => setPw({ ...pw, new1: v })} autoComplete="new-password" /><PasswordStrength password={pw.new1} /></div>
            <div className="field"><label>Repeat new password</label><PasswordInput value={pw.new2} onChange={(v) => setPw({ ...pw, new2: v })} autoComplete="new-password" /></div>
            <div><button type="submit"><Icon name="key" size={16} /> Change password</button></div>
          </div>
        </form>
      </div>
    </div>
  );
}
