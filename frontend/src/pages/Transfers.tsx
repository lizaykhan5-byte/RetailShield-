import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, dateTime } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, usePaged } from "../components/ui";

type Transfer = {
  id: number; product_name: string; sku: string; from_branch_name: string; to_branch: number; to_branch_name: string;
  quantity: number; status: "pending" | "received" | "rejected"; note: string;
  requested_by_name: string; handled_by_name: string | null; created_at: string; handled_at: string | null;
};
type Product = { id: number; name: string; sku: string; stock: number; branch: number; branch_name: string };
type Branch = { id: number; name: string };

const emptyForm = { product: "", to_branch: "", quantity: "", note: "" };

export default function Transfers() {
  const user = currentUser();
  const isSuperAdmin = user.role === "super_admin";
  const isBranchAdmin = user.role === "branch_admin";

  const [transfers, setTransfers] = useState<Transfer[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("transfers/").then(setTransfers).catch((e) => setError(e.message));
    api("products/").then(setProducts).catch(() => {});
  }

  useEffect(() => {
    load();
    api("branches/").then(setBranches).catch(() => {});
  }, []);

  const selected = products.find((p) => p.id === Number(form.product));

  const shown = useMemo(() => {
    const q = search.toLowerCase();
    return (transfers ?? []).filter((t) => (tab === "all" || t.status === tab) &&
      (!q || `${t.product_name} ${t.sku} ${t.from_branch_name} ${t.to_branch_name}`.toLowerCase().includes(q)));
  }, [transfers, tab, search]);
  const paged = usePaged(shown, 10);
  const count = (s: string) => (transfers ?? []).filter((t) => t.status === s).length;

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("transfers/", {
        method: "POST",
        body: JSON.stringify({ product: Number(form.product), to_branch: Number(form.to_branch), quantity: Number(form.quantity), note: form.note }),
      });
      setMessage("Transfer requested. Waiting for the receiving branch.");
      setForm(emptyForm);
      setOpen(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handle(t: Transfer, act: "receive" | "reject") {
    setError("");
    try {
      await api(`transfers/${t.id}/${act}/`, { method: "POST" });
      setMessage(act === "receive" ? `Transfer #${t.id} received: stock moved.` : `Transfer #${t.id} rejected.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function canHandle(t: Transfer) {
    if (t.status !== "pending") return false;
    return isSuperAdmin || (isBranchAdmin && t.to_branch_name === user.branch);
  }

  return (
    <div className="stack">
      <PageHeader
        title="Stock Transfers"
        subtitle="Move stock between branches. The receiving branch admin confirms, and stock moves in one safe transaction."
        actions={
          <>
            <button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("transfers", shown, [
              ["#", (t) => t.id], ["Product", (t) => t.product_name], ["SKU", (t) => t.sku], ["Qty", (t) => t.quantity],
              ["From", (t) => t.from_branch_name], ["To", (t) => t.to_branch_name], ["Status", (t) => t.status],
              ["Requested by", (t) => t.requested_by_name], ["Requested", (t) => t.created_at], ["Handled by", (t) => t.handled_by_name ?? ""],
            ])}><Icon name="download" size={16} /> Export CSV</button>
            <button onClick={() => { setError(""); setOpen(true); }}><Icon name="plus" size={16} /> New transfer</button>
          </>
        }
      />
      <Messages message={message} error={open ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="card">
        <div className="toolbar">
          <div className="segmented" role="tablist">
            {[["all", "All"], ["pending", `Pending (${count("pending")})`], ["received", "Received"], ["rejected", "Rejected"]].map(([k, label]) => (
              <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} role="tab" aria-selected={tab === k}>{label}</button>
            ))}
          </div>
          <SearchBox value={search} onChange={setSearch} placeholder="Search product or branch" />
        </div>
        {!transfers ? <Loading /> : shown.length === 0 ? <Empty icon="transfer" title="No transfers here" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>#</th><th>Product</th><th className="num">Qty</th><th>Route</th><th>Status</th><th>Requested</th><th></th></tr></thead>
                <tbody>
                  {paged.rows.map((t) => (
                    <tr key={t.id}>
                      <td className="mono">#{t.id}</td>
                      <td><strong>{t.product_name}</strong><span className="cell-sub mono">{t.sku}{t.note ? ` · ${t.note}` : ""}</span></td>
                      <td className="num"><strong>{t.quantity}</strong></td>
                      <td>{t.from_branch_name} <span className="muted">→</span> {t.to_branch_name}</td>
                      <td>
                        <span className={`badge ${t.status}`}>{t.status}</span>
                        <div className="steps" style={{ marginTop: 6 }}>
                          <i className="done" /><i className={t.status === "received" ? "done" : t.status === "rejected" ? "bad" : ""} />
                        </div>
                      </td>
                      <td>{t.requested_by_name}<span className="cell-sub">{dateTime(t.created_at)}</span></td>
                      <td className="actions">
                        {canHandle(t) ? (
                          <>
                            <button className="success small" onClick={() => handle(t, "receive")}><Icon name="check" size={14} /> Receive</button>
                            <button className="secondary small" onClick={() => handle(t, "reject")}>Reject</button>
                          </>
                        ) : t.handled_by_name ? <small>by {t.handled_by_name}</small> : null}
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

      {open && (
        <Modal title="New stock transfer" onClose={() => setOpen(false)}
          footer={<><button className="secondary" onClick={() => setOpen(false)}>Cancel</button><button type="submit" form="transfer-form">Request transfer</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="transfer-form" className="form-grid" onSubmit={create}>
            <div className="field full">
              <label>Product (from your branch)</label>
              <select value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value, to_branch: "" })} required>
                <option value="">Choose product</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.branch_name} · {p.stock} in stock</option>)}
              </select>
            </div>
            <div className="field">
              <label>Send to</label>
              <select value={form.to_branch} onChange={(e) => setForm({ ...form, to_branch: e.target.value })} required>
                <option value="">Choose branch</option>
                {branches.filter((b) => !selected || b.id !== selected.branch).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Quantity</label>
              <input type="number" min="1" max={selected?.stock} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
              {selected && <span className="hint">{selected.stock} available</span>}
            </div>
            <div className="field full"><label>Note (optional)</label><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Why is this needed?" /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
