import { useCallback, useEffect, useMemo, useState } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { BADGE, NEXT_ACTION, STEP_LABEL, nextStep } from "../orders";
import type { Order } from "../orders";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, StatCard, usePaged } from "../components/ui";
import { OrderSteps } from "./MyOrders";

const FILTERS = ["all", "pending", "confirmed", "packed", "shipped", "delivered", "cancelled"];

export default function Orders() {
  const user = currentUser();
  const isAdmin = user.role === "super_admin" || user.role === "branch_admin";
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Order | null>(null);
  const [form, setForm] = useState<"" | "cancel" | "refund" | "payment">("");
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => { api("orders/").then(setOrders).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (orders ?? []).filter((o) => (filter === "all" || o.status === filter) &&
      (!q || [o.number, o.customer_name ?? "", o.customer_username ?? "", o.delivery_city].some((v) => v.toLowerCase().includes(q))));
  }, [orders, filter, search]);
  const paged = usePaged(shown, 12);

  const count = (s: string) => orders?.filter((o) => o.status === s).length ?? 0;
  const live = (orders ?? []).filter((o) => o.status !== "cancelled");
  const revenue = live.reduce((t, o) => t + Number(o.total), 0);

  function show(o: Order) { setOpen(o); setForm(""); setReason(""); setAmount(""); setError(""); }

  async function act(path: string, body: object, done: string) {
    if (!open) return;
    setError("");
    try {
      const updated: Order = await api(`orders/${open.id}/${path}/`, { method: "POST", body: JSON.stringify(body) });
      setMessage(`${updated.number}: ${done}`);
      setOpen(updated);
      setForm("");
      load();
    } catch (err) { setError((err as Error).message); }
  }

  const next = open ? nextStep(open.status) : null;
  const refundable = open ? Number(open.paid) - Number(open.refunded) : 0;

  return (
    <div className="stack">
      <PageHeader title="Online Orders" subtitle={user.role === "super_admin" ? "Orders from the online shop, all branches" : `Online orders for ${user.branch}`}
        actions={<button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("orders", shown, [
          ["Order", (o) => o.number], ["Date", (o) => new Date(o.created_at).toLocaleString("en-GB")], ["Branch", (o) => o.branch_name],
          ["Customer", (o) => o.customer_username ?? ""], ["City", (o) => o.delivery_city], ["Status", (o) => o.status],
          ["Payment", (o) => o.payment_method_label], ["Paid", (o) => o.payment_status], ["Total", (o) => o.total]])}>
          <Icon name="download" size={16} /> Export CSV</button>} />
      <Messages message={message} error={open ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="grid cols-4">
        <StatCard label="New (pending)" value={count("pending")} icon="alert" tone="warning" hint="Waiting for confirmation" />
        <StatCard label="To send" value={count("confirmed") + count("packed")} icon="box" tone="info" />
        <StatCard label="On the way" value={count("shipped")} icon="truck" tone="primary" />
        <StatCard label="Order value" value={money(revenue)} icon="money" tone="success" hint={`${live.length} orders, not counting cancelled`} />
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="segmented">
            {FILTERS.map((f) => <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : STEP_LABEL[f]}{f !== "all" && count(f) ? ` (${count(f)})` : ""}</button>)}
          </div>
          <SearchBox value={search} onChange={setSearch} placeholder="Order no., customer or city" />
        </div>
        {!orders ? <Loading /> : shown.length === 0 ? <Empty icon="cart" title="No orders here" text="Orders placed in the online shop will show here." /> : (
          <>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Order</th><th>Customer</th>{user.role === "super_admin" && <th>Branch</th>}<th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead>
              <tbody>{paged.rows.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.number}</strong><span className="cell-sub">{dateTime(o.created_at)}</span></td>
                  <td>{o.customer_name}<span className="cell-sub">{o.delivery_city}</span></td>
                  {user.role === "super_admin" && <td>{o.branch_name}</td>}
                  <td>{o.items.reduce((t, i) => t + i.quantity, 0)}</td>
                  <td className="num"><strong>{money(o.total)}</strong></td>
                  <td><span className={`badge ${BADGE[o.payment_status]}`}>{o.payment_status}</span><span className="cell-sub">{o.payment_method_label}</span></td>
                  <td><span className={`badge ${BADGE[o.status]}`}>{o.status_label}</span></td>
                  <td className="actions"><button className="secondary small" onClick={() => show(o)}>Open</button></td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pager {...paged} />
          </>
        )}
      </div>

      {open && (
        <Modal wide title={`${open.number} · ${open.customer_name}`} onClose={() => setOpen(null)}
          footer={<>
            <button className="secondary" onClick={() => setOpen(null)}>Close</button>
            {next && <button onClick={() => act("status", { status: next }, `now ${STEP_LABEL[next].toLowerCase()}.`)}>
              <Icon name="check" size={16} /> {NEXT_ACTION[next]}</button>}
          </>}>
          <div className="stack">
            {error && <Messages message="" error={error} clear={() => setError("")} />}
            <OrderSteps status={open.status} />
            <div className="grid cols-2">
              <div>
                <small className="muted">Deliver to</small>
                <div>{open.delivery_address}, {open.delivery_city}</div>
                <small className="muted">{open.phone} · {open.customer_email}</small>
                {open.note && <div style={{ marginTop: 6 }}><small className="muted">Note:</small> {open.note}</div>}
              </div>
              <div>
                <small className="muted">Payment</small>
                <div>{open.payment_method_label} · <span className={`badge ${BADGE[open.payment_status]}`}>{open.payment_status}</span></div>
                <small className="muted">Paid {money(open.paid)}{Number(open.refunded) ? `, refunded ${money(open.refunded)}` : ""}
                  {open.handled_by ? ` · last handled by ${open.handled_by}` : ""}</small>
              </div>
            </div>
            <table className="mini-table"><tbody>
              {open.items.map((i) => <tr key={i.id}><td>{i.quantity} × {i.product_name}</td><td className="num">{money(i.unit_price)}</td><td className="num">{money(i.line_total)}</td></tr>)}
              <tr><td>Delivery</td><td></td><td className="num">{money(open.delivery_fee)}</td></tr>
              <tr><td><strong>Total</strong></td><td></td><td className="num"><strong>{money(open.total)}</strong></td></tr>
            </tbody></table>
            {open.payments.length > 0 && (
              <table className="mini-table"><tbody>
                {open.payments.map((p) => <tr key={p.id}><td className="mono">{p.reference}</td><td>{p.kind}</td>
                  <td><span className={`badge ${BADGE[p.status] ?? "neutral"}`}>{p.status}</span></td><td className="num">{money(p.amount)}</td></tr>)}
              </tbody></table>
            )}
            {open.cancel_reason && <small className="muted">Cancelled: {open.cancel_reason}</small>}

            <div className="flex" style={{ flexWrap: "wrap" }}>
              {open.status !== "cancelled" && open.payments.some((p) => p.kind === "payment" && p.status === "pending") &&
                <button className="secondary small" onClick={() => setForm("payment")}><Icon name="money" size={14} /> Payment received</button>}
              {isAdmin && refundable > 0 &&
                <button className="secondary small" onClick={() => { setForm("refund"); setAmount(String(refundable)); }}><Icon name="refresh" size={14} /> Refund</button>}
              {isAdmin && !["delivered", "cancelled"].includes(open.status) &&
                <button className="secondary small" onClick={() => setForm("cancel")}><Icon name="ban" size={14} /> Cancel order</button>}
            </div>

            {form === "payment" && (
              <form className="form-grid" onSubmit={(e) => { e.preventDefault(); act("payment", { note: reason }, "payment recorded."); }}>
                <div className="field full"><label>Bank or receipt reference (optional)</label><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="e.g. HBL ref 552187" /></div>
                <button type="submit">Mark as paid</button>
              </form>
            )}
            {form === "refund" && (
              <form className="form-grid" onSubmit={(e) => { e.preventDefault(); act("refund", { amount, reason }, `refunded ${money(amount)}.`); }}>
                <div className="field"><label>Amount (max {money(refundable)})</label><input type="number" min={1} max={refundable} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
                <div className="field"><label>Reason</label><input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="e.g. One bottle broken" /></div>
                <button type="submit" className="danger">Refund</button>
              </form>
            )}
            {form === "cancel" && (
              <form className="form-grid" onSubmit={(e) => { e.preventDefault(); act("cancel", { reason }, "cancelled, stock put back."); }}>
                <div className="field full"><label>Reason (the customer sees it)</label><input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="e.g. Customer asked to cancel" /></div>
                <button type="submit" className="danger">Cancel order and refund</button>
              </form>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
