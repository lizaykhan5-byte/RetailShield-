import { useEffect, useMemo, useState } from "react";
import { api, currentUser, dateTime } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, PageHeader, Pager, SearchBox, StatCard, usePaged } from "../components/ui";

export type Movement = {
  id: number; created_at: string; product_name: string; sku: string; branch_name: string;
  kind: string; kind_label: string; change: number; balance_after: number; note: string; user: string;
};

export const KINDS: [string, string][] = [["", "All movements"], ["opening", "Opening stock"], ["adjustment", "Adjustment"],
  ["sale", "Sale"], ["order", "Online order"], ["order_cancel", "Order cancelled"], ["purchase", "Purchase received"],
  ["transfer_in", "Transfer in"], ["transfer_out", "Transfer out"]];

export default function Inventory() {
  const isSuper = currentUser().role === "super_admin";
  const [rows, setRows] = useState<Movement[] | null>(null);
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null);
    api(`stock-movements/${kind ? `?kind=${kind}` : ""}`).then(setRows).catch((e) => setError(e.message));
  }, [kind]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((m) => !q || m.product_name.toLowerCase().includes(q) || m.sku.toLowerCase().includes(q) || m.user.toLowerCase().includes(q));
  }, [rows, search]);
  const paged = usePaged(shown, 15);
  const stockIn = shown.filter((m) => m.change > 0).reduce((s, m) => s + m.change, 0);
  const stockOut = shown.filter((m) => m.change < 0).reduce((s, m) => s - m.change, 0);

  return (
    <div className="stack">
      <PageHeader title="Inventory History" subtitle="Every stock-in and stock-out (sales, transfers, purchases, adjustments), newest first"
        actions={<button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("inventory_history", shown, [
          ["Date", (m) => new Date(m.created_at).toLocaleString("en-GB")], ["Branch", (m) => m.branch_name], ["Product", (m) => m.product_name],
          ["SKU", (m) => m.sku], ["Type", (m) => m.kind_label], ["Change", (m) => m.change], ["Balance after", (m) => m.balance_after],
          ["Note", (m) => m.note], ["User", (m) => m.user]])}><Icon name="download" size={16} /> Export CSV</button>} />
      <Messages message="" error={error} clear={() => setError("")} />
      <div className="grid cols-3">
        <StatCard label="Stock in" value={`+${stockIn.toLocaleString()}`} icon="plus" tone="success" hint="units added" />
        <StatCard label="Stock out" value={`-${stockOut.toLocaleString()}`} icon="trend" tone="warning" hint="units removed" />
        <StatCard label="Movements" value={shown.length.toLocaleString()} icon="refresh" tone="info" hint="newest 500 rows" />
      </div>
      <div className="card">
        <div className="toolbar">
          <SearchBox value={search} onChange={setSearch} placeholder="Search product, SKU or user" />
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
        {!rows ? <Loading /> : shown.length === 0 ? <Empty icon="refresh" title="No stock movements" /> : (
          <>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Date</th><th>Product</th>{isSuper && <th>Branch</th>}<th>Type</th><th className="num">Change</th><th className="num">Balance</th><th>Note</th><th>User</th></tr></thead>
              <tbody>{paged.rows.map((m) => (
                <tr key={m.id}>
                  <td>{dateTime(m.created_at)}</td>
                  <td><strong>{m.product_name}</strong><span className="cell-sub mono">{m.sku}</span></td>
                  {isSuper && <td>{m.branch_name}</td>}
                  <td><span className="badge neutral">{m.kind_label}</span></td>
                  <td className={`num ${m.change > 0 ? "text-success" : "text-danger"}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                  <td className="num">{m.balance_after}</td>
                  <td>{m.note || "-"}</td>
                  <td>{m.user}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pager {...paged} />
          </>
        )}
      </div>
    </div>
  );
}
