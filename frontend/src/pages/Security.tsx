import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, dateTime } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, StatCard } from "../components/ui";

type Overview = {
  cards: { failed_logins_24h: number; locked_accounts_24h: number; denied_24h: number; open_incidents: number; blocked_ips: number };
  locked_accounts: string[];
  locked_now: { username: string; until: string; long: boolean }[];
  blocked_ips: { ip: string; blocked_at: string; until: string; username: string; details: string }[];
  rules: { attempts: number; lock_minutes: number; second_chance: number; ip_block_hours: number };
  suspicious_ips: { ip: string; failed: number; accounts: number; usernames: string[] }[];
  recent_alerts: { id: number; timestamp: string; username: string; action: string; details: string; ip: string; branch: string }[];
  last_backup: { filename: string; created_at: string; verified: boolean } | null;
  last_test: { run_id: string | null; total: number; passed: number; failed: number; warning: number; at: string | null };
};
type Test = { id: number; run_id: string; target: string; category: string; category_label: string; name: string;
  result: string; evidence: string; source: string; tested_by: string; created_at: string };
type Incident = { id: number; title: string; severity: string; status: string; branch: number | null; branch_name: string;
  description: string; action_taken: string; reported_by_name: string; created_at: string; resolved_at: string | null };
type Branch = { id: number; name: string };

const CATEGORIES = [["config", "Configuration"], ["auth", "Login / passwords"], ["access", "Access control"],
  ["injection", "SQL injection"], ["xss", "XSS"], ["data", "Data & backups"], ["other", "Other"]];
const RESULT_LABEL: Record<string, string> = { passed: "Protected", failed: "Vulnerable", warning: "Warning" };
const emptyTest = { target: "", category: "injection", name: "", result: "passed", evidence: "" };
const emptyIncident = { title: "", severity: "medium", status: "open", branch: "" as string | number, description: "", action_taken: "" };

export default function Security() {
  const [tab, setTab] = useState<"monitor" | "tests" | "incidents">("monitor");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [tests, setTests] = useState<Test[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [running, setRunning] = useState(false);
  const [testForm, setTestForm] = useState<typeof emptyTest | null>(null);
  const [incident, setIncident] = useState<(typeof emptyIncident & { id?: number }) | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api("security/overview/").then(setOverview).catch((e) => setError(e.message));
    api("security/tests/").then(setTests).catch(() => {});
    api("security/incidents/").then(setIncidents).catch(() => {});
  }, []);
  useEffect(() => { load(); api("branches/").then(setBranches).catch(() => {}); }, [load]);

  const latestRun = overview?.last_test.run_id;
  const runs = useMemo(() => {
    const groups: Record<string, Test[]> = {};
    for (const t of tests ?? []) (groups[t.run_id] ??= []).push(t);
    return Object.entries(groups);
  }, [tests]);

  async function selfCheck() {
    setRunning(true); setError("");
    try {
      const r = await api("security/self-check/", { method: "POST" });
      const passed = r.results.filter((t: Test) => t.result === "passed").length;
      setMessage(`Self-check ${r.run_id}: ${passed} of ${r.results.length} tests passed.`);
      setTab("tests");
      load();
    } catch (err) { setError((err as Error).message); }
    setRunning(false);
  }

  async function unblockIp(ip: string) {
    if (!window.confirm(`Unblock ${ip}? Logins from this address will be allowed again.`)) return;
    setError("");
    try {
      const r = await api("security/unblock-ip/", { method: "POST", body: JSON.stringify({ ip }) });
      setMessage(r.detail); load();
    } catch (err) { setError((err as Error).message); }
  }

  async function unlockAccount(username: string) {
    setError("");
    try {
      const r = await api("unlock/", { method: "POST", body: JSON.stringify({ username }) });
      setMessage(r.detail); load();
    } catch (err) { setError((err as Error).message); }
  }

  async function saveTest(e: FormEvent) {
    e.preventDefault();
    if (!testForm) return;
    try {
      await api("security/tests/", { method: "POST", body: JSON.stringify(testForm) });
      setMessage("Test result recorded."); setTestForm(null); load();
    } catch (err) { setError((err as Error).message); }
  }

  async function saveIncident(e: FormEvent) {
    e.preventDefault();
    if (!incident) return;
    const { id, ...body } = incident;
    try {
      await api(id ? `security/incidents/${id}/` : "security/incidents/", {
        method: id ? "PATCH" : "POST", body: JSON.stringify({ ...body, branch: body.branch || null }) });
      setMessage(id ? "Incident updated." : "Incident recorded."); setIncident(null); load();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="stack">
      <PageHeader title="Security Center" subtitle="Monitoring, security testing and incident records. Super Admin only."
        actions={<button onClick={selfCheck} disabled={running}><Icon name="shield" size={16} /> {running ? "Testing..." : "Run security self-check"}</button>} />
      <Messages message={message} error={testForm || incident ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      {!overview ? <div className="card"><Loading /></div> : (
        <div className="grid cols-4">
          <StatCard label="Failed logins (24h)" value={overview.cards.failed_logins_24h} icon="lock" tone={overview.cards.failed_logins_24h ? "danger" : "success"} />
          <StatCard label="Locked accounts (24h)" value={overview.cards.locked_accounts_24h} icon="ban" tone={overview.cards.locked_accounts_24h ? "danger" : "success"}
            hint={overview.cards.blocked_ips ? `${overview.cards.blocked_ips} IP blocked` : (overview.locked_accounts.join(", ") || "none")} />
          <StatCard label="Last self-check" value={overview.last_test.total ? `${overview.last_test.passed}/${overview.last_test.total}` : "-"} icon="checkCircle"
            tone={overview.last_test.failed ? "danger" : "success"} hint={overview.last_test.at ? `passed · ${dateTime(overview.last_test.at)}` : "not run yet"} />
          <StatCard label="Open incidents" value={overview.cards.open_incidents} icon="alert" tone={overview.cards.open_incidents ? "warning" : "success"}
            hint={overview.last_backup ? `Last backup ${overview.last_backup.created_at.slice(0, 16)}` : "No backup yet"} />
        </div>
      )}

      <div className="segmented" style={{ alignSelf: "flex-start" }}>
        <button className={tab === "monitor" ? "on" : ""} onClick={() => setTab("monitor")}>Monitoring</button>
        <button className={tab === "tests" ? "on" : ""} onClick={() => setTab("tests")}>Security tests</button>
        <button className={tab === "incidents" ? "on" : ""} onClick={() => setTab("incidents")}>Incidents</button>
      </div>

      {tab === "monitor" && overview && (
        <div className="grid main-side top">
          <div className="card">
            <div className="card-header"><div><h2>Recent security alerts</h2><p>Failed logins, locked accounts, denied actions and restores</p></div></div>
            {overview.recent_alerts.length === 0 ? <Empty icon="shield" title="No alerts" /> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>When</th><th>User</th><th>What</th><th>IP address</th></tr></thead>
                <tbody>{overview.recent_alerts.map((a) => (
                  <tr key={a.id}><td>{dateTime(a.timestamp)}</td><td>{a.username}<span className="cell-sub">{a.branch}</span></td>
                    <td><span className={`badge ${a.action.includes("RESTORE_COMPLETED") ? "info" : "danger"}`}>{a.action.replaceAll("_", " ").toLowerCase()}</span>
                      <span className="cell-sub evidence">{a.details}</span></td>
                    <td className="mono">{a.ip}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
          <div className="stack">
          <div className="card">
            <div className="card-header"><div><h2>Blocked IP addresses</h2>
              <p>{overview.rules.attempts} wrong passwords lock the account for {overview.rules.lock_minutes} min. {overview.rules.second_chance} more wrong tries after that block the IP for {overview.rules.ip_block_hours} h.</p></div></div>
            {overview.blocked_ips.length === 0 ? <Empty icon="checkCircle" title="No blocked IPs" /> : (
              <ul className="list">{overview.blocked_ips.map((b) => (
                <li key={b.ip}><span className="dot" style={{ background: "var(--danger)" }} />
                  <div className="grow"><div className="title mono">{b.ip}</div>
                    <small>Blocked {dateTime(b.blocked_at)} until {dateTime(b.until)}. Last try on {b.username}.</small></div>
                  <button className="secondary small" onClick={() => unblockIp(b.ip)}>Unblock</button></li>
              ))}</ul>
            )}
          </div>
          <div className="card">
            <div className="card-header"><div><h2>Locked accounts</h2><p>Locked right now</p></div></div>
            {overview.locked_now.length === 0 ? <Empty icon="checkCircle" title="No locked accounts" /> : (
              <ul className="list">{overview.locked_now.map((a) => (
                <li key={a.username}><span className="dot" style={{ background: a.long ? "var(--danger)" : "var(--warning)" }} />
                  <div className="grow"><div className="title">{a.username}</div>
                    <small>{a.long ? "Repeated attack" : "Too many wrong passwords"}, locked until {dateTime(a.until)}</small></div>
                  <button className="secondary small" onClick={() => unlockAccount(a.username)}>Unlock</button></li>
              ))}</ul>
            )}
          </div>
          <div className="card">
            <div className="card-header"><div><h2>Suspicious IP addresses</h2><p>5 or more failed logins in 24 hours</p></div></div>
            {overview.suspicious_ips.length === 0 ? <Empty icon="checkCircle" title="None today" /> : (
              <ul className="list">{overview.suspicious_ips.map((s) => (
                <li key={s.ip}><span className="dot" style={{ background: "var(--danger)" }} />
                  <div className="grow"><div className="title mono">{s.ip}</div><small>{s.failed} failed logins on {s.accounts} account(s): {s.usernames.join(", ")}</small></div></li>
              ))}</ul>
            )}
          </div>
          </div>
        </div>
      )}

      {tab === "tests" && (
        <div className="card">
          <div className="card-header">
            <div><h2>Security test results</h2><p>Self-check runs real requests against this server. You can also record attack-tool or manual results.</p></div>
            <div className="flex">
              <button className="secondary small" disabled={!tests?.length} onClick={() => downloadCsv("security_tests", tests ?? [], [
                ["Run", (t) => t.run_id], ["Date", (t) => new Date(t.created_at).toLocaleString("en-GB")], ["Target", (t) => t.target],
                ["Category", (t) => t.category_label], ["Test", (t) => t.name], ["Result", (t) => RESULT_LABEL[t.result]], ["Evidence", (t) => t.evidence],
                ["Source", (t) => t.source], ["Tested by", (t) => t.tested_by]])}><Icon name="download" size={14} /> CSV</button>
              <button className="small" onClick={() => { setError(""); setTestForm({ ...emptyTest }); }}><Icon name="plus" size={14} /> Record a test</button>
            </div>
          </div>
          {!tests ? <Loading /> : tests.length === 0 ? <Empty icon="shield" title="No tests yet" text="Click Run security self-check." /> : (
            runs.slice(0, 6).map(([run, rows]) => (
              <div key={run} style={{ marginTop: 12 }}>
                <div className="report-meta" style={{ paddingTop: 6 }}>
                  <strong style={{ color: "var(--text)" }}>{run}</strong>{run === latestRun && <span className="badge primary">latest</span>}
                  <span>{dateTime(rows[0].created_at)}</span><span>{rows[0].target}</span><span>by {rows[0].tested_by || rows[0].source}</span>
                  <span>{rows.filter((t) => t.result === "passed").length}/{rows.length} protected</span>
                </div>
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>Category</th><th>Test</th><th>Result</th><th>Evidence</th></tr></thead>
                  <tbody>{rows.map((t) => (
                    <tr key={t.id}><td>{t.category_label}</td><td><strong>{t.name}</strong></td>
                      <td><span className={`badge ${t.result === "warning" ? "warning" : t.result}`}>{RESULT_LABEL[t.result]}</span></td>
                      <td className="evidence">{t.evidence}</td></tr>
                  ))}</tbody>
                </table></div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "incidents" && (
        <div className="card">
          <div className="card-header">
            <div><h2>Incidents</h2><p>Write down what happened and how it was fixed. Incidents can't be deleted.</p></div>
            <button className="small" onClick={() => { setError(""); setIncident({ ...emptyIncident }); }}><Icon name="plus" size={14} /> New incident</button>
          </div>
          {!incidents ? <Loading /> : incidents.length === 0 ? <Empty icon="alert" title="No incidents" /> : (
            <div className="table-wrap" style={{ marginTop: 12 }}><table className="table">
              <thead><tr><th>Incident</th><th>Severity</th><th>Status</th><th>Branch</th><th>Reported</th><th></th></tr></thead>
              <tbody>{incidents.map((i) => (
                <tr key={i.id}>
                  <td><strong>{i.title}</strong><span className="cell-sub evidence">{i.action_taken || i.description}</span></td>
                  <td><span className={`badge ${i.severity}`}>{i.severity}</span></td>
                  <td><span className={`badge ${i.status}`}>{i.status}</span>{i.resolved_at && <span className="cell-sub">{dateTime(i.resolved_at)}</span>}</td>
                  <td>{i.branch_name || "-"}</td>
                  <td>{dateTime(i.created_at)}<span className="cell-sub">{i.reported_by_name}</span></td>
                  <td className="actions"><button className="secondary small" onClick={() => { setError(""); setIncident({ ...i, branch: i.branch ?? "" }); }}>Open</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      )}

      {testForm && (
        <Modal title="Record a security test" onClose={() => setTestForm(null)}
          footer={<><button className="secondary" onClick={() => setTestForm(null)}>Cancel</button><button type="submit" form="test-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="test-form" className="form-grid" onSubmit={saveTest}>
            <div className="field full"><label>Target system</label><input value={testForm.target} onChange={(e) => setTestForm({ ...testForm, target: e.target.value })} required placeholder="e.g. Group 5 system on 192.168.1.20 (lab)" /></div>
            <div className="field"><label>Category</label><select value={testForm.category} onChange={(e) => setTestForm({ ...testForm, category: e.target.value })}>
              {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div className="field"><label>Result</label><select value={testForm.result} onChange={(e) => setTestForm({ ...testForm, result: e.target.value })}>
              <option value="passed">Protected (attack blocked)</option><option value="failed">Vulnerable (attack worked)</option><option value="warning">Warning</option></select></div>
            <div className="field full"><label>Test</label><input value={testForm.name} onChange={(e) => setTestForm({ ...testForm, name: e.target.value })} required placeholder="e.g. SQL injection in login form" /></div>
            <div className="field full"><label>Evidence</label><textarea rows={3} value={testForm.evidence} onChange={(e) => setTestForm({ ...testForm, evidence: e.target.value })} placeholder="What you sent and what came back, e.g. HTTP 400, no token. Screenshot name." /></div>
          </form>
        </Modal>
      )}

      {incident && (
        <Modal wide title={incident.id ? "Incident" : "New incident"} onClose={() => setIncident(null)}
          footer={<><button className="secondary" onClick={() => setIncident(null)}>Cancel</button><button type="submit" form="incident-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="incident-form" className="form-grid" onSubmit={saveIncident}>
            <div className="field full"><label>Title</label><input value={incident.title} onChange={(e) => setIncident({ ...incident, title: e.target.value })} required /></div>
            <div className="field"><label>Severity</label><select value={incident.severity} onChange={(e) => setIncident({ ...incident, severity: e.target.value })}>
              {["low", "medium", "high", "critical"].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></div>
            <div className="field"><label>Status</label><select value={incident.status} onChange={(e) => setIncident({ ...incident, status: e.target.value })}>
              <option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option></select></div>
            <div className="field full"><label>Branch</label><select value={incident.branch} onChange={(e) => setIncident({ ...incident, branch: e.target.value ? Number(e.target.value) : "" })}>
              <option value="">Whole company</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
            <div className="field full"><label>What happened</label><textarea rows={3} value={incident.description} onChange={(e) => setIncident({ ...incident, description: e.target.value })} required /></div>
            <div className="field full"><label>What we did (recovery)</label><textarea rows={3} value={incident.action_taken} onChange={(e) => setIncident({ ...incident, action_taken: e.target.value })} placeholder="e.g. Blocked the account, restored the verified backup of 4 Dec, checked the logs" /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
