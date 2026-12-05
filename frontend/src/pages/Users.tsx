import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, dateTime, roleLabel } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, PasswordInput, PasswordStrength, SearchBox, initials, usePaged } from "../components/ui";

type User = {
  id: number; username: string; email: string; first_name: string; last_name: string; is_active: boolean;
  role: "super_admin" | "branch_admin" | "staff"; branch: number | null; branch_name: string; last_login: string | null;
};
type Branch = { id: number; name: string };

const emptyForm = { username: "", email: "", first_name: "", last_name: "", password: "", role: "staff", branch: "" };

export default function Users() {
  const me = currentUser();
  const isSuperAdmin = me.role === "super_admin";

  const [users, setUsers] = useState<User[] | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [form, setForm] = useState({ ...emptyForm });
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("users/").then(setUsers).catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
    if (isSuperAdmin) api("branches/").then(setBranches).catch(() => {});
  }, []);

  const shown = useMemo(() => {
    const q = search.toLowerCase();
    return (users ?? []).filter((u) => (!roleFilter || u.role === roleFilter) &&
      (!q || `${u.username} ${u.email} ${u.first_name} ${u.last_name} ${u.branch_name}`.toLowerCase().includes(q)));
  }, [users, search, roleFilter]);
  const paged = usePaged(shown, 10);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const body: Record<string, unknown> = { ...form, branch: form.branch ? Number(form.branch) : null };
      if (!isSuperAdmin) body.role = "staff";
      await api("users/", { method: "POST", body: JSON.stringify(body) });
      setMessage(`User ${form.username} created.`);
      setForm({ ...emptyForm });
      setAdding(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(u: User) {
    setError("");
    try {
      await api(`users/${u.id}/${u.is_active ? "deactivate" : "activate"}/`, { method: "POST" });
      setMessage(`${u.username} is now ${u.is_active ? "deactivated (logged out everywhere)" : "active"}.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetting) return;
    setError("");
    try {
      const res = await api(`users/${resetting.id}/reset-password/`, { method: "POST", body: JSON.stringify({ password: newPassword }) });
      setMessage(res.detail);
      setResetting(null);
      setNewPassword("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const canChange = (u: User) => u.username !== me.username && u.role !== "super_admin" && (isSuperAdmin || u.role === "staff");

  return (
    <div className="stack">
      <PageHeader
        title="Users"
        subtitle={isSuperAdmin ? "Add Branch Admins and Staff to any branch." : `Add Staff to ${me.branch}. Passwords are stored as hashes, never as text.`}
        actions={
          <>
            <button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("users", shown, [
              ["Username", (u) => u.username], ["Name", (u) => `${u.first_name} ${u.last_name}`.trim()], ["Email", (u) => u.email],
              ["Role", (u) => roleLabel[u.role]], ["Branch", (u) => u.branch_name], ["Active", (u) => (u.is_active ? "yes" : "no")], ["Last login", (u) => u.last_login ?? ""],
            ])}><Icon name="download" size={16} /> Export CSV</button>
            <button onClick={() => { setError(""); setAdding(true); }}><Icon name="plus" size={16} /> Add user</button>
          </>
        }
      />
      <Messages message={message} error={adding || resetting ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="card">
        <div className="toolbar">
          <SearchBox value={search} onChange={setSearch} placeholder="Search name, username, email" />
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
            <option value="">All roles</option>
            <option value="super_admin">Super Admin</option>
            <option value="branch_admin">Branch Admin</option>
            <option value="staff">Staff</option>
          </select>
        </div>
        {!users ? <Loading /> : shown.length === 0 ? <Empty icon="users" title="No users found" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>User</th><th>Role</th><th>Branch</th><th>Status</th><th>Last login</th><th></th></tr></thead>
                <tbody>
                  {paged.rows.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="flex">
                          <div className="avatar">{initials(u.first_name, u.last_name, u.username)}</div>
                          <div><strong>{u.first_name ? `${u.first_name} ${u.last_name}` : u.username}</strong>
                            <span className="cell-sub">{u.username}{u.email ? ` · ${u.email}` : ""}</span></div>
                        </div>
                      </td>
                      <td><span className={`badge plain ${u.role === "staff" ? "neutral" : "primary"}`}>{roleLabel[u.role]}</span></td>
                      <td>{u.branch_name}</td>
                      <td>{u.is_active ? <span className="badge success">Active</span> : <span className="badge danger">Deactivated</span>}</td>
                      <td>{dateTime(u.last_login)}</td>
                      <td className="actions">
                        {canChange(u) && (
                          <>
                            <button className="secondary small" onClick={() => { setError(""); setNewPassword(""); setResetting(u); }}><Icon name="key" size={14} /> Reset password</button>
                            <button className={`small ${u.is_active ? "secondary" : "success"}`} onClick={() => toggle(u)}>{u.is_active ? "Deactivate" : "Activate"}</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager {...paged} />
          </>
        )}
      </div>

      {adding && (
        <Modal title="Add user" onClose={() => setAdding(false)}
          footer={<><button className="secondary" onClick={() => setAdding(false)}>Cancel</button><button type="submit" form="user-form">Create user</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="user-form" className="form-grid" onSubmit={create}>
            <div className="field"><label>First name</label><input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
            <div className="field"><label>Last name</label><input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></div>
            <div className="field"><label>Username</label><input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required placeholder="e.g. lahore_cashier2" /></div>
            <div className="field"><label>Email</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="for login and password reset" /></div>
            {isSuperAdmin ? (
              <>
                <div className="field">
                  <label>Role</label>
                  <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                    <option value="branch_admin">Branch Admin</option>
                    <option value="staff">Staff</option>
                  </select>
                </div>
                <div className="field">
                  <label>Branch</label>
                  <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} required>
                    <option value="">Choose branch</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <div className="field full"><span className="hint">New user will be <b>Staff</b> in <b>{me.branch}</b>.</span></div>
            )}
            <div className="field full">
              <label>Temporary password</label>
              <PasswordInput value={form.password} onChange={(v) => setForm({ ...form, password: v })} autoComplete="new-password" />
              <PasswordStrength password={form.password} />
            </div>
          </form>
        </Modal>
      )}

      {resetting && (
        <Modal title={`Reset password for ${resetting.username}`} onClose={() => setResetting(null)}
          footer={<><button className="secondary" onClick={() => setResetting(null)}>Cancel</button><button type="submit" form="reset-form">Set password</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="reset-form" className="stack" onSubmit={resetPassword}>
            <p className="mt-0 muted">The user will be logged out everywhere and must use the new password.</p>
            <div className="field">
              <label>New password</label>
              <PasswordInput value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
              <PasswordStrength password={newPassword} />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
