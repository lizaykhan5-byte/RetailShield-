import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, PageHeader, Pager, SearchBox, usePaged } from "../components/ui";

type Log = { id: number; timestamp: string; username: string; branch_name: string; action: string; details: string; ip_address: string | null };

const isFailure = (a: string) => ["FAILED", "BLOCKED", "DENIED", "RATE_LIMITED"].some((w) => a.includes(w));
const groups: Record<string, (a: string) => boolean> = {
  "": () => true,
  login: (a) => a.startsWith("LOGIN") || a.startsWith("LOGOUT") || a.startsWith("ACCOUNT") || a.startsWith("PASSWORD"),
  data: (a) => /^(PRODUCT|TRANSFER|PO|SUPPLIER)_/.test(a),
  admin: (a) => /^(BRANCH|USER|PROFILE)_/.test(a),
  backup: (a) => a.startsWith("BACKUP") || a.startsWith("RESTORE"),
};

export default function AuditLogs() {
  const user = currentUser();
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [day, setDay] = useState("");
  const [unlockName, setUnlockName] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("audit-logs/").then(setLogs).catch((e) => setError(e.message));
  }

  useEffect(load, []);

  const shown = useMemo(() => {
    const q = search.toLowerCase();
    return (logs ?? []).filter((l) =>
      groups[group](l.action) && (!failuresOnly || isFailure(l.action)) &&
      (!day || l.timestamp.slice(0, 10) === day) &&
      (!q || `${l.username} ${l.action} ${l.details} ${l.ip_address} ${l.branch_name}`.toLowerCase().includes(q)));
  }, [logs, search, group, failuresOnly, day]);
  const paged = usePaged(shown, 15);

  async function unlock(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api("unlock/", { method: "POST", body: JSON.stringify({ username: unlockName }) });
      setMessage(res.detail);
      setUnlockName("");
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Audit Logs"
        subtitle="Read-only record of every login, change, backup and restore, with date, user, branch and IP. Nobody can edit or delete it."
        actions={
          <>
            <button className="secondary" onClick={load}><Icon name="refresh" size={16} /> Refresh</button>
            <button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("audit_logs", shown, [
              ["Time", (l) => l.timestamp], ["User", (l) => l.username], ["Branch", (l) => l.branch_name ?? "-"],
              ["Action", (l) => l.action], ["Details", (l) => l.details], ["IP", (l) => l.ip_address ?? ""],
            ])}><Icon name="download" size={16} /> Export CSV</button>
          </>
        }
      />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />

      {user.role === "super_admin" && (
        <form className="card toolbar" onSubmit={unlock} style={{ borderBottom: "1px solid var(--border)" }}>
          <Icon name="lock" />
          <span className="muted">Locked out after 5 failed logins?</span>
          <input placeholder="Username to unlock" value={unlockName} onChange={(e) => setUnlockName(e.target.value)} required />
          <button type="submit">Unlock account</button>
        </form>
      )}

      <div className="card">
        <div className="toolbar">
          <SearchBox value={search} onChange={setSearch} placeholder="Search user, action, IP, details" />
          <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Type of action">
            <option value="">All actions</option>
            <option value="login">Logins & passwords</option>
            <option value="data">Products, transfers, orders</option>
            <option value="admin">Branches & users</option>
            <option value="backup">Backups & restores</option>
          </select>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Filter by date" />
          <label className="check"><input type="checkbox" checked={failuresOnly} onChange={(e) => setFailuresOnly(e.target.checked)} /> Failures only</label>
          <span className="grow" />
          <span className="muted">{shown.length} of {logs?.length ?? 0} records</span>
        </div>
        {!logs ? <Loading rows={6} /> : shown.length === 0 ? <Empty icon="log" title="No matching records" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Time</th><th>User</th><th>Branch</th><th>Action</th><th>Details</th><th>IP address</th></tr></thead>
                <tbody>
                  {paged.rows.map((l) => (
                    <tr key={l.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{new Date(l.timestamp).toLocaleString("en-GB")}</td>
                      <td><strong>{l.username}</strong></td>
                      <td>{l.branch_name ?? "-"}</td>
                      <td><span className={`badge plain ${isFailure(l.action) ? "danger" : l.action.includes("SUCCESS") || l.action.includes("CREATE") ? "success" : "neutral"}`}>{l.action}</span></td>
                      <td>{l.details}</td>
                      <td className="mono">{l.ip_address ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager {...paged} />
          </>
        )}
      </div>
    </div>
  );
}
