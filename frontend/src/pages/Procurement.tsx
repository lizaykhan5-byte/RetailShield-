import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, usePaged } from "../components/ui";

type Item = { product: number; product_name?: string; quantity: number; unit_cost: string };
type Order = {
  id: number; branch_name: string; supplier_name: string; status: "draft" | "approved" | "received" | "cancelled";
  items: Item[]; total: string; created_by_name: string; approved_by_name: string | null; created_at: string;
};
type Product = { id: number; name: string; branch: number; branch_name: string };
type Supplier = { id: number; name: string; phone: string; email: string };
type Branch = { id: number; name: string };

const emptyLine = { product: "", quantity: "", unit_cost: "" };
const emptySupplier = { name: "", phone: "", email: "" };

export default function Procurement() {
  const user = currentUser();
  const isSuperAdmin = user.role === "super_admin";
  const isAdmin = isSuperAdmin || user.role === "branch_admin";

  const [view, setView] = useState<"orders" | "suppliers">("orders");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [supplier, setSupplier] = useState("");
  const [branch, setBranch] = useState("");
  const [lines, setLines] = useState([{ ...emptyLine }]);
  const [supplierForm, setSupplierForm] = useState<typeof emptySupplier & { id?: number } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("purchase-orders/").then(setOrders).catch((e) => setError(e.message));
    api("products/").then(setProducts).catch(() => {});
    api("suppliers/").then(setSuppliers).catch(() => {});
  }

  useEffect(() => {
    load();
    if (isSuperAdmin) api("branches/").then(setBranches).catch(() => {});
  }, []);

  const branchProducts = isSuperAdmin ? products.filter((p) => String(p.branch) === branch) : products;
  const draftTotal = lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unit_cost || 0), 0);

  const shown = useMemo(() => {
    const q = search.toLowerCase();
    return (orders ?? []).filter((o) => (tab === "all" || o.status === tab) &&
      (!q || `PO-${o.id} ${o.supplier_name} ${o.branch_name}`.toLowerCase().includes(q)));
  }, [orders, tab, search]);
  const paged = usePaged(shown, 10);
  const count = (s: string) => (orders ?? []).filter((o) => o.status === s).length;

  function setLine(i: number, field: string, value: string) {
    setLines(lines.map((l, idx) => (idx === i ? { ...l, [field]: value } : l)));
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const body: Record<string, unknown> = {
        supplier: Number(supplier),
        items: lines.map((l) => ({ product: Number(l.product), quantity: Number(l.quantity), unit_cost: l.unit_cost })),
      };
      if (isSuperAdmin) body.branch = Number(branch);
      await api("purchase-orders/", { method: "POST", body: JSON.stringify(body) });
      setMessage("Purchase order created as Draft. A branch admin must approve it.");
      setLines([{ ...emptyLine }]);
      setSupplier("");
      setOpen(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function act(o: Order, action: "approve" | "receive" | "cancel") {
    setError("");
    try {
      await api(`purchase-orders/${o.id}/${action}/`, { method: "POST" });
      setMessage({ approve: `PO-${o.id} approved.`, receive: `PO-${o.id} received: stock added.`, cancel: `PO-${o.id} cancelled.` }[action]);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveSupplier(e: FormEvent) {
    e.preventDefault();
    if (!supplierForm) return;
    setError("");
    const { id, ...body } = supplierForm;
    try {
      await api(id ? `suppliers/${id}/` : "suppliers/", { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
      setMessage(`Supplier ${body.name} saved.`);
      setSupplierForm(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function deleteSupplier(s: Supplier) {
    setError("");
    try {
      await api(`suppliers/${s.id}/`, { method: "DELETE" });
      setMessage(`Supplier ${s.name} deleted.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const step = (o: Order) => ({ draft: 1, approved: 2, received: 3, cancelled: 0 })[o.status];

  return (
    <div className="stack">
      <PageHeader
        title="Procurement"
        subtitle="Order stock from suppliers: Draft → Approved by branch admin → Received (stock goes up)."
        actions={
          view === "orders" ? (
            <>
              <button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("purchase_orders", shown, [
                ["PO", (o) => `PO-${o.id}`], ["Supplier", (o) => o.supplier_name], ["Branch", (o) => o.branch_name],
                ["Items", (o) => o.items.map((it) => `${it.quantity} x ${it.product_name}`).join("; ")],
                ["Total (Rs)", (o) => o.total], ["Status", (o) => o.status], ["Created by", (o) => o.created_by_name], ["Created", (o) => o.created_at],
              ])}><Icon name="download" size={16} /> Export CSV</button>
              <button onClick={() => { setError(""); setOpen(true); }}><Icon name="plus" size={16} /> New purchase order</button>
            </>
          ) : isSuperAdmin ? <button onClick={() => { setError(""); setSupplierForm({ ...emptySupplier }); }}><Icon name="plus" size={16} /> Add supplier</button> : null
        }
      />
      <div className="segmented" style={{ alignSelf: "flex-start" }}>
        <button className={view === "orders" ? "on" : ""} onClick={() => setView("orders")}>Purchase orders</button>
        <button className={view === "suppliers" ? "on" : ""} onClick={() => setView("suppliers")}>Suppliers ({suppliers.length})</button>
      </div>
      <Messages message={message} error={open || supplierForm ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      {view === "orders" ? (
        <div className="card">
          <div className="toolbar">
            <div className="segmented">
              {[["all", "All"], ["draft", `Draft (${count("draft")})`], ["approved", `Approved (${count("approved")})`], ["received", "Received"], ["cancelled", "Cancelled"]].map(([k, label]) => (
                <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
              ))}
            </div>
            <SearchBox value={search} onChange={setSearch} placeholder="Search PO, supplier, branch" />
          </div>
          {!orders ? <Loading /> : shown.length === 0 ? <Empty icon="cart" title="No purchase orders here" /> : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>PO</th><th>Supplier</th><th>Items</th><th className="num">Total</th><th>Status</th><th>Created</th><th></th></tr></thead>
                  <tbody>
                    {paged.rows.map((o) => (
                      <tr key={o.id}>
                        <td><strong className="mono">PO-{o.id}</strong><span className="cell-sub">{o.branch_name}</span></td>
                        <td>{o.supplier_name}</td>
                        <td>{o.items.map((it) => `${it.quantity} × ${it.product_name}`).join(", ")}</td>
                        <td className="num"><strong>{money(o.total)}</strong></td>
                        <td>
                          <span className={`badge ${o.status}`}>{o.status}</span>
                          <div className="steps" style={{ marginTop: 6 }}>
                            {[1, 2, 3].map((n) => <i key={n} className={o.status === "cancelled" ? "bad" : step(o) >= n ? "done" : ""} />)}
                          </div>
                        </td>
                        <td>{o.created_by_name}<span className="cell-sub">{dateTime(o.created_at)}{o.approved_by_name ? ` · approved by ${o.approved_by_name}` : ""}</span></td>
                        <td className="actions">
                          {isAdmin && o.status === "draft" && <button className="small" onClick={() => act(o, "approve")}>Approve</button>}
                          {isAdmin && o.status === "approved" && <button className="success small" onClick={() => act(o, "receive")}><Icon name="truck" size={14} /> Receive</button>}
                          {isAdmin && (o.status === "draft" || o.status === "approved") && <button className="secondary small" onClick={() => act(o, "cancel")}>Cancel</button>}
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
      ) : (
        <div className="card">
          {suppliers.length === 0 ? <Empty icon="truck" title="No suppliers yet" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Supplier</th><th>Phone</th><th>Email</th><th></th></tr></thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.name}</strong></td><td>{s.phone || "-"}</td><td>{s.email || "-"}</td>
                      <td className="actions">
                        {isSuperAdmin && (
                          <>
                            <button className="secondary small" onClick={() => { setError(""); setSupplierForm({ ...s }); }}><Icon name="edit" size={14} /> Edit</button>
                            <button className="secondary small icon-only" onClick={() => deleteSupplier(s)} aria-label={`Delete ${s.name}`}><Icon name="trash" size={14} /></button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {open && (
        <Modal wide title="New purchase order" onClose={() => setOpen(false)}
          footer={<><strong style={{ marginRight: "auto" }}>Total: {money(draftTotal)}</strong><button className="secondary" onClick={() => setOpen(false)}>Cancel</button><button type="submit" form="po-form">Create as draft</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="po-form" className="stack" onSubmit={create}>
            <div className="form-grid">
              {isSuperAdmin && (
                <div className="field">
                  <label>Branch</label>
                  <select value={branch} onChange={(e) => { setBranch(e.target.value); setLines([{ ...emptyLine }]); }} required>
                    <option value="">Choose branch</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Supplier</label>
                <select value={supplier} onChange={(e) => setSupplier(e.target.value)} required>
                  <option value="">Choose supplier</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            {lines.map((l, i) => (
              <div className="form-grid" key={i} style={{ gridTemplateColumns: "2fr 1fr 1fr auto", alignItems: "end" }}>
                <div className="field">
                  {i === 0 && <label>Product</label>}
                  <select value={l.product} onChange={(e) => setLine(i, "product", e.target.value)} required>
                    <option value="">Choose product</option>
                    {branchProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="field">{i === 0 && <label>Qty</label>}<input type="number" min="1" value={l.quantity} onChange={(e) => setLine(i, "quantity", e.target.value)} required /></div>
                <div className="field">{i === 0 && <label>Unit cost (Rs)</label>}<input type="number" min="0" step="0.01" value={l.unit_cost} onChange={(e) => setLine(i, "unit_cost", e.target.value)} required /></div>
                <button type="button" className="secondary icon-only" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, idx) => idx !== i))} aria-label="Remove line"><Icon name="trash" size={16} /></button>
              </div>
            ))}
            <div><button type="button" className="secondary" onClick={() => setLines([...lines, { ...emptyLine }])}><Icon name="plus" size={16} /> Add item</button></div>
          </form>
        </Modal>
      )}

      {supplierForm && (
        <Modal title={supplierForm.id ? "Edit supplier" : "Add supplier"} onClose={() => setSupplierForm(null)}
          footer={<><button className="secondary" onClick={() => setSupplierForm(null)}>Cancel</button><button type="submit" form="supplier-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="supplier-form" className="form-grid" onSubmit={saveSupplier}>
            <div className="field full"><label>Company name</label><input value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} required autoFocus /></div>
            <div className="field"><label>Phone</label><input value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} /></div>
            <div className="field"><label>Email</label><input type="email" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
