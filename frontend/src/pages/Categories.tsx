import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser } from "../api";
import { Empty, Icon, Loading, Messages, Modal, PageHeader } from "../components/ui";

type Category = { id: number; name: string; description: string; product_count: number };

export default function Categories() {
  const isSuper = currentUser().role === "super_admin";
  const [rows, setRows] = useState<Category[] | null>(null);
  const [form, setForm] = useState<{ id?: number; name: string; description: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = () => { api("categories/").then(setRows).catch((e) => setError(e.message)); };
  useEffect(load, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    try {
      const body = JSON.stringify({ name: form.name, description: form.description });
      await api(form.id ? `categories/${form.id}/` : "categories/", { method: form.id ? "PATCH" : "POST", body });
      setMessage(form.id ? "Category updated." : "Category added.");
      setForm(null);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`categories/${deleting.id}/`, { method: "DELETE" });
      setMessage(`${deleting.name} deleted. Its products are kept without a category.`);
      load();
    } catch (err) { setError((err as Error).message); }
    setDeleting(null);
  }

  return (
    <div className="stack">
      <PageHeader title="Categories" subtitle="Groups of products, shared by all branches. Products are assigned on the Products page."
        actions={isSuper && <button onClick={() => { setError(""); setForm({ name: "", description: "" }); }}><Icon name="plus" size={16} /> Add category</button>} />
      <Messages message={message} error={form ? "" : error} clear={() => { setMessage(""); setError(""); }} />
      <div className="card">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty icon="filter" title="No categories yet" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Category</th><th>Description</th><th className="num">Products{isSuper ? "" : " (your branch)"}</th>{isSuper && <th></th>}</tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong></td>
                <td>{c.description || "-"}</td>
                <td className="num">{c.product_count}</td>
                {isSuper && <td className="actions">
                  <button className="secondary small" onClick={() => { setError(""); setForm({ ...c }); }}><Icon name="edit" size={14} /> Edit</button>
                  <button className="secondary small icon-only" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}><Icon name="trash" size={14} /></button>
                </td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      {form && (
        <Modal title={form.id ? "Edit category" : "Add category"} onClose={() => setForm(null)}
          footer={<><button className="secondary" onClick={() => setForm(null)}>Cancel</button><button type="submit" form="cat-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="cat-form" className="form-grid" onSubmit={save}>
            <div className="field full"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus /></div>
            <div className="field full"><label>Description</label><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal title="Delete category?" onClose={() => setDeleting(null)}
          footer={<><button className="secondary" onClick={() => setDeleting(null)}>Cancel</button><button className="danger" onClick={remove}>Delete</button></>}>
          <p className="mt-0">Delete <b>{deleting.name}</b>? Its {deleting.product_count} products are kept, but without a category.</p>
        </Modal>
      )}
    </div>
  );
}
