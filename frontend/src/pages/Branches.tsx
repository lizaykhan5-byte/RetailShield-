import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, money } from "../api";
import { Empty, Icon, Loading, Messages, Modal, PageHeader } from "../components/ui";

type Branch = { id: number; name: string; city: string; address: string; phone: string; is_active: boolean };
type Product = { branch: number; price: string; stock: number };
type User = { branch: number | null; is_active: boolean };

export default function Branches() {
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState<{ id?: number; name: string; city: string; address: string; phone: string } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("branches/").then(setBranches).catch((e) => setError(e.message));
    api("products/").then(setProducts).catch(() => {});
    api("users/").then(setUsers).catch(() => {});
  }

  useEffect(load, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    try {
      const body = { name: form.name, city: form.city, address: form.address, phone: form.phone };
      if (form.id) {
        await api(`branches/${form.id}/`, { method: "PATCH", body: JSON.stringify(body) });
        setMessage("Branch updated.");
      } else {
        await api("branches/", { method: "POST", body: JSON.stringify(body) });
        setMessage("Branch added. Next, add its Branch Admin on the Users page.");
      }
      setForm(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(b: Branch) {
    try {
      await api(`branches/${b.id}/`, { method: "PATCH", body: JSON.stringify({ is_active: !b.is_active }) });
      setMessage(`${b.name} is now ${b.is_active ? "closed" : "open"}.`);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Branches"
        subtitle="All branches share one database. Every record carries its branch_id, and each branch only sees its own data."
        actions={<button onClick={() => { setError(""); setForm({ name: "", city: "", address: "", phone: "" }); }}><Icon name="plus" size={16} /> Add branch</button>}
      />
      <Messages message={message} error={form ? "" : error} clear={() => { setMessage(""); setError(""); }} />
      {!branches ? <div className="card"><Loading /></div> : branches.length === 0 ? <div className="card"><Empty icon="building" title="No branches yet" /></div> : (
        <div className="grid cols-3">
          {branches.map((b) => {
            const items = products.filter((p) => p.branch === b.id);
            const value = items.reduce((s, p) => s + Number(p.price) * p.stock, 0);
            const staff = users.filter((u) => u.branch === b.id && u.is_active).length;
            return (
              <div className="card" key={b.id}>
                <div className="card-header">
                  <div className="flex">
                    <div className="stat-icon tone-primary"><Icon name="building" size={20} /></div>
                    <div><h2>{b.name} {b.is_active ? <span className="badge success">Open</span> : <span className="badge danger">Closed</span>}</h2>
                      <p>{b.city} · branch_id {b.id}</p></div>
                  </div>
                  <button className="secondary small icon-only" onClick={() => { setError(""); setForm({ ...b }); }} aria-label={`Edit ${b.name}`}><Icon name="edit" size={14} /></button>
                </div>
                <div className="card-body" style={{ paddingBottom: 0 }}>
                  <small>{b.address || "No address yet"}{b.phone ? ` · ${b.phone}` : ""}</small>
                </div>
                <div className="card-body grid cols-3" style={{ gap: 8 }}>
                  <div><div className="stat-label">Products</div><strong>{items.length}</strong></div>
                  <div><div className="stat-label">Active users</div><strong>{staff}</strong></div>
                  <div><div className="stat-label">Stock value</div><strong>{money(value)}</strong></div>
                </div>
                <div className="card-body" style={{ paddingTop: 0 }}>
                  <button className={`small ${b.is_active ? "secondary" : ""}`} onClick={() => toggle(b)}>
                    <Icon name={b.is_active ? "ban" : "check"} size={14} /> {b.is_active ? "Close branch" : "Open branch"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <Modal title={form.id ? "Edit branch" : "Add branch"} onClose={() => setForm(null)}
          footer={<><button className="secondary" onClick={() => setForm(null)}>Cancel</button><button type="submit" form="branch-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="branch-form" className="form-grid" onSubmit={save}>
            <div className="field full"><label>Branch name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus placeholder="e.g. RetailShield Multan" /></div>
            <div className="field"><label>City</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required /></div>
            <div className="field"><label>Phone</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="field full"><label>Address</label><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
