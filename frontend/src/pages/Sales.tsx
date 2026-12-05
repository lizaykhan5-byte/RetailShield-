import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, StatCard, usePaged } from "../components/ui";

type Sale = {
  id: number; branch: number; branch_name: string; product: number; product_name: string; sku: string;
  quantity: number; unit_price: string; total: string; profit: string; sold_by_name: string; created_at: string;
};
type Product = { id: number; branch: number; branch_name: string; name: string; sku: string; price: string; stock: number };

const PERIODS = [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]];

export default function Sales() {
  const user = currentUser();
  const isSuperAdmin = user.role === "super_admin";

  const [sales, setSales] = useState<Sale[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [days, setDays] = useState("30");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [selling, setSelling] = useState(false);
  const [form, setForm] = useState({ product: "", quantity: "1" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    setSales(null);
    api(`sales/?days=${days}`).then(setSales).catch((e) => setError(e.message));
  }
  function loadProducts() {
    api("products/").then(setProducts).catch(() => {});
  }

  useEffect(load, [days]);
  useEffect(loadProducts, []);

  const branches = useMemo(() => [...new Set((sales ?? []).map((s) => s.branch_name))].sort(), [sales]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (sales ?? []).filter((s) =>
      (!q || s.product_name.toLowerCase().includes(q) || s.sku.toLowerCase().includes(q) || s.sold_by_name.toLowerCase().includes(q)) &&
      (!branchFilter || s.branch_name === branchFilter));
  }, [sales, search, branchFilter]);
  const paged = usePaged(shown, 12);

  const totals = useMemo(() => shown.reduce(
    (t, s) => ({ revenue: t.revenue + Number(s.total), profit: t.profit + Number(s.profit), units: t.units + s.quantity }),
    { revenue: 0, profit: 0, units: 0 }), [shown]);

  const chosen = products.find((p) => String(p.id) === form.product);
  const qty = Number(form.quantity) || 0;

  async function sell(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const sale: Sale = await api("sales/", { method: "POST", body: JSON.stringify({ product: Number(form.product), quantity: qty }) });
      setMessage(`Sold ${sale.quantity} x ${sale.product_name} for ${money(sale.total)}.`);
      setSelling(false);
      setForm({ product: "", quantity: "1" });
      load();
      loadProducts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    downloadCsv("sales", shown, [
      ["Date", (s) => new Date(s.created_at).toLocaleString("en-GB")], ["Branch", (s) => s.branch_name],
      ["Product", (s) => s.product_name], ["SKU", (s) => s.sku], ["Quantity", (s) => s.quantity],
      ["Unit price (Rs)", (s) => s.unit_price], ["Total (Rs)", (s) => s.total], ["Profit (Rs)", (s) => s.profit],
      ["Sold by", (s) => s.sold_by_name],
    ]);
  }

  return (
    <div className="stack">
      <PageHeader
        title="Sales"
        subtitle={isSuperAdmin ? "Sales of all branches" : `Sales of ${user.branch}`}
        actions={
          <>
            <button className="secondary" onClick={exportCsv} disabled={!shown.length}><Icon name="download" size={16} /> Export CSV</button>
            <button onClick={() => { setError(""); setSelling(true); }}><Icon name="plus" size={16} /> New sale</button>
          </>
        }
      />
      <Messages message={message} error={selling ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="grid cols-4">
        <StatCard label="Revenue" value={money(totals.revenue)} icon="money" tone="primary" hint={PERIODS.find((p) => p[0] === days)?.[1]} />
        <StatCard label="Profit" value={money(totals.profit)} icon="trend" tone="success"
          hint={totals.revenue ? `${((totals.profit / totals.revenue) * 100).toFixed(1)}% margin` : "no sales"} />
        <StatCard label="Sales" value={shown.length.toLocaleString()} icon="cart" tone="info"
          hint={shown.length ? `average ${money(totals.revenue / shown.length)}` : ""} />
        <StatCard label="Units sold" value={totals.units.toLocaleString()} icon="box" tone="warning" />
      </div>

      <div className="card">
        <div className="toolbar">
          <SearchBox value={search} onChange={setSearch} placeholder="Search product, SKU or seller" />
          <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period">
            {PERIODS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          {isSuperAdmin && (
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} aria-label="Filter by branch">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
        </div>
        {!sales ? <Loading /> : shown.length === 0 ? (
          <Empty icon="trend" title="No sales found" text={search ? "Try another search." : "Record a sale with the New sale button."} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Date</th><th>Product</th>{isSuperAdmin && <th>Branch</th>}<th className="num">Qty</th><th className="num">Price</th><th className="num">Total</th><th className="num">Profit</th><th>Sold by</th></tr>
                </thead>
                <tbody>
                  {paged.rows.map((s) => (
                    <tr key={s.id}>
                      <td>{dateTime(s.created_at)}</td>
                      <td><strong>{s.product_name}</strong><span className="cell-sub mono">{s.sku}</span></td>
                      {isSuperAdmin && <td>{s.branch_name}</td>}
                      <td className="num">{s.quantity}</td>
                      <td className="num">{money(s.unit_price)}</td>
                      <td className="num"><strong>{money(s.total)}</strong></td>
                      <td className="num text-success">{money(s.profit)}</td>
                      <td>{s.sold_by_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager {...paged} />
          </>
        )}
      </div>

      {selling && (
        <Modal title="New sale" onClose={() => setSelling(false)}
          footer={<><button className="secondary" onClick={() => setSelling(false)}>Cancel</button><button type="submit" form="sale-form" disabled={saving || !chosen}>{saving ? "Saving..." : "Record sale"}</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="sale-form" className="form-grid" onSubmit={sell}>
            <div className="field full">
              <label>Product</label>
              <select value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} required autoFocus>
                <option value="">Choose product</option>
                {products.filter((p) => p.stock > 0).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {money(p.price)} · {p.stock} in stock{isSuperAdmin ? ` · ${p.branch_name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Quantity</label>
              <input type="number" min="1" max={chosen?.stock} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
            </div>
            <div className="field">
              <label>Total</label>
              <input value={chosen ? money(Number(chosen.price) * qty) : "-"} readOnly aria-readonly="true" />
            </div>
            <p className="hint full mt-0">The price comes from the product on the server, and the stock goes down straight away.</p>
          </form>
        </Modal>
      )}
    </div>
  );
}
