import { useEffect, useMemo, useState } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { BADGE } from "../orders";
import { Empty, Icon, Loading, Messages, PageHeader, Pager, SearchBox, StatCard, usePaged } from "../components/ui";

type Payment = { id: number; reference: string; kind: string; method_label: string; amount: string; status: string; note: string;
  created_at: string; order_number: string; branch_name: string; customer: string; recorded_by: string | null };
type Totals = { received: string; refunded: string; pending: string; net: string };

export default function Payments() {
  const isSuper = currentUser().role === "super_admin";
  const [rows, setRows] = useState<Payment[] | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [kind, setKind] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("payments/").then((r) => { setRows(r.results); setTotals(r.totals); }).catch((e) => setError(e.message));
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((p) => (kind === "all" || p.kind === kind || p.status === kind) &&
      (!q || [p.reference, p.order_number, p.customer].some((v) => v.toLowerCase().includes(q))));
  }, [rows, kind, search]);
  const paged = usePaged(shown, 15);

  return (
    <div className="stack">
      <PageHeader title="Payments" subtitle="Every payment and refund from online orders. These records can't be changed."
        actions={<button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("payments", shown, [
          ["Reference", (p) => p.reference], ["Date", (p) => new Date(p.created_at).toLocaleString("en-GB")], ["Order", (p) => p.order_number],
          ["Branch", (p) => p.branch_name], ["Customer", (p) => p.customer], ["Type", (p) => p.kind], ["Method", (p) => p.method_label],
          ["Status", (p) => p.status], ["Amount", (p) => p.amount], ["Recorded by", (p) => p.recorded_by ?? ""]])}>
          <Icon name="download" size={16} /> Export CSV</button>} />
      <Messages message="" error={error} clear={() => setError("")} />
      <div className="grid cols-4">
        <StatCard label="Received" value={totals ? money(totals.received) : "-"} icon="money" tone="success" />
        <StatCard label="Refunded" value={totals ? money(totals.refunded) : "-"} icon="refresh" tone="danger" />
        <StatCard label="Waiting (unpaid)" value={totals ? money(totals.pending) : "-"} icon="alert" tone="warning" hint="Cash on delivery and bank transfers" />
        <StatCard label="Net" value={totals ? money(totals.net) : "-"} icon="trend" tone="primary" />
      </div>
      <div className="card">
        <div className="toolbar">
          <div className="segmented">
            {[["all", "All"], ["payment", "Payments"], ["refund", "Refunds"], ["pending", "Unpaid"], ["failed", "Failed"]].map(([k, l]) =>
              <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{l}</button>)}
          </div>
          <SearchBox value={search} onChange={setSearch} placeholder="Reference, order or customer" />
        </div>
        {!rows ? <Loading /> : shown.length === 0 ? <Empty icon="money" title="No payments here" /> : (
          <>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Reference</th><th>Date</th><th>Order</th>{isSuper && <th>Branch</th>}<th>Customer</th><th>Type</th><th>Method</th><th>Status</th><th>Amount</th></tr></thead>
              <tbody>{paged.rows.map((p) => (
                <tr key={p.id}>
                  <td className="mono">{p.reference}</td>
                  <td>{dateTime(p.created_at)}</td>
                  <td>{p.order_number}</td>
                  {isSuper && <td>{p.branch_name}</td>}
                  <td>{p.customer}</td>
                  <td>{p.kind === "refund" ? <span className="badge danger">Refund</span> : <span className="badge plain neutral">Payment</span>}</td>
                  <td>{p.method_label}</td>
                  <td><span className={`badge ${BADGE[p.status] ?? "neutral"}`}>{p.status}</span>{p.recorded_by && <span className="cell-sub">by {p.recorded_by}</span>}</td>
                  <td className="num"><strong>{p.kind === "refund" ? "−" : ""}{money(p.amount)}</strong></td>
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
