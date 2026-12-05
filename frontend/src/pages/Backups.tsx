import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Alert, Empty, Icon, Loading, Messages, Modal, PageHeader, StatCard } from "../components/ui";

type Backup = { filename: string; kind: "manual" | "daily" | "prerestore"; created_at: string; size_kb: number; verified: boolean };

export default function Backups() {
  const navigate = useNavigate();
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [restoring, setRestoring] = useState<Backup | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("backups/").then(setBackups).catch((e) => setError(e.message));
  }

  useEffect(load, []);

  async function backupNow() {
    setBusy(true);
    setError("");
    try {
      const res = await api("backups/create/", { method: "POST" });
      setMessage(`Backup saved: ${res.filename} (SHA-256 ${res.sha256.slice(0, 12)}...)`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function verify(b: Backup) {
    setError("");
    setMessage("");
    try {
      const res = await api("backups/verify/", { method: "POST", body: JSON.stringify({ filename: b.filename }) });
      if (res.verified) setMessage(`${b.filename}: checksum OK, the file is unchanged.`);
      else setError(`${b.filename}: checksum does NOT match. Do not restore this file.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function restore(e: FormEvent) {
    e.preventDefault();
    if (!restoring) return;
    setBusy(true);
    setError("");
    try {
      await api("backups/restore/", { method: "POST", body: JSON.stringify({ filename: restoring.filename, confirm: confirmText }) });
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      navigate("/login");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const list = backups ?? [];
  const latest = list[0];
  const daily = list.find((b) => b.kind === "daily");

  return (
    <div className="stack">
      <PageHeader
        title="Backup & Restore"
        subtitle="Backups are saved in a separate folder (RetailShield\backups) with a SHA-256 checksum. Every backup and restore is in the audit log."
        actions={<button onClick={backupNow} disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="database" size={16} />} Backup now</button>}
      />
      <Messages message={message} error={restoring ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="grid cols-3">
        <StatCard label="Backups stored" value={list.length} icon="database" tone="primary" hint={`${list.reduce((s, b) => s + b.size_kb, 0).toFixed(0)} KB in total`} />
        <StatCard label="Latest backup" value={latest ? latest.created_at.slice(11, 16) : "-"} icon="refresh" tone="info" hint={latest ? latest.created_at.slice(0, 10) : "none yet"} />
        <StatCard label="Automatic daily backup" value={daily ? "On" : "Not yet"} icon="checkCircle" tone={daily ? "success" : "warning"} hint={daily ? `last: ${daily.created_at}` : "set up Windows Task Scheduler (Step 12)"} />
      </div>

      <div className="card">
        {!backups ? <Loading /> : list.length === 0 ? <Empty icon="database" title="No backups yet" text='Click "Backup now" to make the first one.' /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>File</th><th>Type</th><th>Created</th><th className="num">Size</th><th>Checksum</th><th></th></tr></thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.filename}>
                    <td className="mono">{b.filename}</td>
                    <td><span className={`badge ${b.kind}`}>{b.kind === "prerestore" ? "safety copy" : b.kind}</span></td>
                    <td>{b.created_at}</td>
                    <td className="num">{b.size_kb} KB</td>
                    <td>{b.verified ? <span className="text-success">✓ OK</span> : <span className="text-danger">✗ Changed</span>}</td>
                    <td className="actions">
                      <button className="secondary small" onClick={() => verify(b)}><Icon name="shieldCheck" size={14} /> Verify</button>
                      <button className="secondary small" onClick={() => { setError(""); setConfirmText(""); setRestoring(b); }}><Icon name="refresh" size={14} /> Restore</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {restoring && (
        <Modal title="Restore this backup?" onClose={() => setRestoring(null)}
          footer={<><button className="secondary" onClick={() => setRestoring(null)}>Cancel</button>
            <button className="danger" type="submit" form="restore-form" disabled={busy || confirmText !== restoring.filename}>{busy ? "Restoring..." : "Restore"}</button></>}>
          {error && <Alert type="error">{error}</Alert>}
          <div className="danger-zone">
            <p>All data goes back to <b>{restoring.created_at}</b>. A safety copy of the current data is made first, and the <b>audit logs are kept</b>.</p>
            <form id="restore-form" className="field" onSubmit={restore}>
              <label>Type the file name to confirm</label>
              <input className="mono" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={restoring.filename} autoFocus />
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
