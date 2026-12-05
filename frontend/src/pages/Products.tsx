import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, usePaged } from "../components/ui";

type Product = {
  id: number; branch: number; branch_name: string; category: number | null; category_name: string; name: string; sku: string;
  description: string; image_url: string; is_active: boolean; price: string; cost_price: string; stock: number;
};
type Branch = { id: number; name: string };
type Category = { id: number; name: string };
type Movement = { id: number; created_at: string; kind_label: string; change: number; balance_after: number; note: string; user: string };

const LOW = 10;
const emptyForm = { name: "", sku: "", price: "", cost_price: "", stock: "", branch: "", category: "", description: "", is_active: true };

function margin(p: Product) {
  const price = Number(p.price);
  return price > 0 ? (((price - Number(p.cost_price)) / price) * 100).toFixed(1) : "0.0";
}

export function Thumb({ p, size = 40 }: { p: { name: string; image_url: string }; size?: number }) {
  return p.image_url
    ? <img className="thumb" src={p.image_url} alt="" width={size} height={size} />
    : <span className="thumb noimg" style={{ width: size, height: size }}>{p.name.slice(0, 1)}</span>;
}

export default function Products() {
  const user = currentUser();
  const isSuperAdmin = user.role === "super_admin";
  const isAdmin = user.role !== "staff";

  const [products, setProducts] = useState<Product[] | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [adjust, setAdjust] = useState({ change: "", reason: "" });
  const [history, setHistory] = useState<{ product: Product; rows: Movement[] | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("products/").then(setProducts).catch((e) => setError(e.message));
  }

  useEffect(() => {
    load();
    api("categories/").then(setCategories).catch(() => {});
    if (isSuperAdmin) api("branches/").then(setBranches).catch(() => {});
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products ?? []).filter((p) =>
      (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) &&
      (!branchFilter || String(p.branch) === branchFilter) &&
      (!categoryFilter || String(p.category ?? "") === categoryFilter) &&
      (!lowOnly || p.stock < LOW));
  }, [products, search, branchFilter, categoryFilter, lowOnly]);
  const paged = usePaged(shown, 10);

  function openNew() {
    setError("");
    setForm(emptyForm);
    setEditing("new");
  }

  function openEdit(p: Product) {
    setError("");
    setForm({ name: p.name, sku: p.sku, price: p.price, cost_price: p.cost_price, stock: String(p.stock), branch: String(p.branch),
      category: p.category ? String(p.category) : "", description: p.description, is_active: p.is_active });
    setEditing(p);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    const body: Record<string, unknown> = {
      name: form.name, sku: form.sku, price: form.price, cost_price: form.cost_price || "0", stock: Number(form.stock),
      category: form.category ? Number(form.category) : null, description: form.description, is_active: form.is_active,
    };
    if (isSuperAdmin) body.branch = Number(form.branch);
    try {
      if (editing && editing !== "new") {
        await api(`products/${editing.id}/`, { method: "PATCH", body: JSON.stringify(body) });
        setMessage(`${form.name} updated.`);
        setEditing(null);
      } else {
        const created: Product = await api("products/", { method: "POST", body: JSON.stringify(body) });
        setMessage(`${form.name} added. You can add a photo now.`);
        setEditing(created);
      }
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage(file: File | undefined) {
    if (!file || !editing || editing === "new") return;
    setError("");
    const data = new FormData();
    data.append("image", file);
    try {
      const res = await fetch(`/api/products/${editing.id}/image/`, {
        method: "POST", body: data, headers: { Authorization: `Token ${localStorage.getItem("token")}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.detail || [body.image].flat().join(" ") || "Upload failed.");
      setEditing(body);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeImage() {
    if (!editing || editing === "new") return;
    try {
      setEditing(await api(`products/${editing.id}/image/`, { method: "DELETE" }));
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`products/${deleting.id}/`, { method: "DELETE" });
      setMessage(`${deleting.name} deleted.`);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
    setDeleting(null);
  }

  async function saveAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    setError("");
    try {
      const p: Product = await api(`products/${adjusting.id}/adjust/`, { method: "POST", body: JSON.stringify({ change: Number(adjust.change), reason: adjust.reason }) });
      setMessage(`${p.name}: stock is now ${p.stock}.`);
      setAdjusting(null);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  function openHistory(p: Product) {
    setHistory({ product: p, rows: null });
    api(`products/${p.id}/history/`).then((rows) => setHistory({ product: p, rows })).catch((e) => setError(e.message));
  }

  function exportCsv() {
    downloadCsv("products", shown, [
      ["Name", (p) => p.name], ["SKU", (p) => p.sku], ["Category", (p) => p.category_name], ["Branch", (p) => p.branch_name],
      ["Cost (Rs)", (p) => p.cost_price], ["Price (Rs)", (p) => p.price], ["Margin %", (p) => margin(p)], ["Stock", (p) => p.stock],
      ["In shop", (p) => (p.is_active ? "Yes" : "No")], ["Stock value (Rs)", (p) => (Number(p.price) * p.stock).toFixed(2)],
    ]);
  }

  const lowCount = (products ?? []).filter((p) => p.stock < LOW).length;
  const modalOpen = editing || adjusting;

  return (
    <div className="stack">
      <PageHeader
        title="Products & Stock"
        subtitle={isSuperAdmin ? "All branches" : `Products of ${user.branch}`}
        actions={
          <>
            <button className="secondary" onClick={exportCsv} disabled={!shown.length}><Icon name="download" size={16} /> Export CSV</button>
            <button onClick={openNew}><Icon name="plus" size={16} /> Add product</button>
          </>
        }
      />
      <Messages message={message} error={modalOpen ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="card">
        <div className="toolbar">
          <SearchBox value={search} onChange={setSearch} placeholder="Search by name or SKU" />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {isSuperAdmin && (
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} aria-label="Filter by branch">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <label className="check"><input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low stock only ({lowCount})</label>
        </div>
        {!products ? <Loading /> : shown.length === 0 ? (
          <Empty title="No products found" text={search || lowOnly ? "Try another search or filter." : "Add your first product."} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Product</th><th>Category</th>{isSuperAdmin && <th>Branch</th>}<th className="num">Cost</th><th className="num">Price</th><th className="num">Margin</th><th className="num">Stock</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                  {paged.rows.map((p) => (
                    <tr key={p.id}>
                      <td><div className="flex"><Thumb p={p} /><div><strong>{p.name}</strong><span className="cell-sub mono">{p.sku}</span></div></div></td>
                      <td>{p.category_name || "-"}</td>
                      {isSuperAdmin && <td>{p.branch_name}</td>}
                      <td className="num muted">{money(p.cost_price)}</td>
                      <td className="num">{money(p.price)}</td>
                      <td className="num">{margin(p)}%</td>
                      <td className="num"><strong>{p.stock}</strong></td>
                      <td>
                        {!p.is_active ? <span className="badge neutral">Hidden</span>
                          : p.stock === 0 ? <span className="badge danger">Out of stock</span>
                          : p.stock < LOW ? <span className="badge warning">Low stock</span>
                          : <span className="badge success">In stock</span>}
                      </td>
                      <td className="actions">
                        <button className="secondary small" onClick={() => openEdit(p)}><Icon name="edit" size={14} /> Edit</button>
                        <button className="secondary small icon-only" onClick={() => openHistory(p)} aria-label={`Stock history of ${p.name}`} title="Stock history"><Icon name="log" size={14} /></button>
                        {isAdmin && <button className="secondary small icon-only" onClick={() => { setError(""); setAdjust({ change: "", reason: "" }); setAdjusting(p); }} aria-label={`Adjust stock of ${p.name}`} title="Adjust stock"><Icon name="refresh" size={14} /></button>}
                        {isAdmin && <button className="secondary small icon-only" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`}><Icon name="trash" size={14} /></button>}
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

      {editing && (
        <Modal title={editing === "new" ? "Add product" : `Edit ${editing.name}`} onClose={() => setEditing(null)} wide
          footer={<><button className="secondary" onClick={() => setEditing(null)}>Close</button><button type="submit" form="product-form" disabled={saving}>{saving ? "Saving..." : "Save"}</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="product-form" className="form-grid" onSubmit={save}>
            <div className="field full"><label>Product name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus /></div>
            <div className="field"><label>SKU</label><input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required /></div>
            <div className="field">
              <label>Category</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">No category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            {isSuperAdmin && (
              <div className="field">
                <label>Branch</label>
                <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} required>
                  <option value="">Choose branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}
            <div className="field"><label>Cost price (Rs)</label><input type="number" step="0.01" min="0" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} placeholder="What you pay the supplier" /></div>
            <div className="field"><label>Sale price (Rs)</label><input type="number" step="0.01" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></div>
            <div className="field"><label>Stock (units)</label><input type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} required /></div>
            <div className="field full"><label>Description</label><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Shown to customers in the online shop" /></div>
            <label className="check full"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Available in the online shop</label>
            <div className="field full">
              <label>Photo</label>
              {editing === "new" ? <p className="hint mt-0">Save the product first, then add a photo.</p> : (
                <div className="flex">
                  <Thumb p={editing} size={64} />
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => uploadImage(e.target.files?.[0])} aria-label="Upload photo" />
                  {editing.image_url && <button type="button" className="secondary small" onClick={removeImage}>Remove</button>}
                </div>
              )}
              <p className="hint mt-0">JPG, PNG or WEBP, up to 2 MB. The server checks the file and gives it a new random name.</p>
            </div>
          </form>
        </Modal>
      )}

      {adjusting && (
        <Modal title={`Adjust stock: ${adjusting.name}`} onClose={() => setAdjusting(null)}
          footer={<><button className="secondary" onClick={() => setAdjusting(null)}>Cancel</button><button type="submit" form="adjust-form">Save adjustment</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="adjust-form" className="form-grid" onSubmit={saveAdjust}>
            <div className="field"><label>Change (units)</label><input type="number" value={adjust.change} onChange={(e) => setAdjust({ ...adjust, change: e.target.value })} required autoFocus placeholder="10 or -3" /></div>
            <div className="field"><label>Stock after</label><input readOnly value={adjust.change ? adjusting.stock + Number(adjust.change) : adjusting.stock} /></div>
            <div className="field full"><label>Reason</label><input value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} required placeholder="e.g. 2 bottles broken, found 10 in store room" /></div>
            <p className="hint full mt-0">Use + to add stock (stock-in) and - to remove stock (stock-out). It is saved in the inventory history and the audit log.</p>
          </form>
        </Modal>
      )}

      {history && (
        <Modal title={`Stock history: ${history.product.name}`} onClose={() => setHistory(null)} wide
          footer={<button className="secondary" onClick={() => setHistory(null)}>Close</button>}>
          {!history.rows ? <Loading /> : history.rows.length === 0 ? <Empty icon="log" title="No history yet" /> : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Date</th><th>Type</th><th className="num">Change</th><th className="num">Balance</th><th>Note</th><th>User</th></tr></thead>
              <tbody>{history.rows.map((m) => (
                <tr key={m.id}>
                  <td>{dateTime(m.created_at)}</td><td>{m.kind_label}</td>
                  <td className={`num ${m.change > 0 ? "text-success" : "text-danger"}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                  <td className="num">{m.balance_after}</td><td>{m.note || "-"}</td><td>{m.user}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Modal>
      )}

      {deleting && (
        <Modal title="Delete product?" onClose={() => setDeleting(null)}
          footer={<><button className="secondary" onClick={() => setDeleting(null)}>Cancel</button><button className="danger" onClick={remove}>Delete</button></>}>
          <p className="mt-0">Delete <b>{deleting.name}</b> ({deleting.sku}) from {deleting.branch_name}? This is written to the audit log.</p>
        </Modal>
      )}
    </div>
  );
}
