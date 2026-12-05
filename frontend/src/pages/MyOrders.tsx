import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, dateTime, money } from "../api";
import { BADGE, FLOW, STEP_LABEL } from "../orders";
import type { Order } from "../orders";
import { Alert, Empty, Icon, Loading, Messages, PageHeader } from "../components/ui";

export function OrderSteps({ status }: { status: string }) {
  if (status === "cancelled") return <div className="steps"><span className="badge danger" style={{ flex: 1 }}>Cancelled</span></div>;
  const at = FLOW.indexOf(status);
  return (
    <div className="steps" aria-label={`Status: ${STEP_LABEL[status]}`}>
      {FLOW.map((s, i) => <span key={s} className={i < at ? "done" : i === at ? "now" : ""}>{STEP_LABEL[s]}</span>)}
    </div>
  );
}

export default function MyOrders() {
  const [params] = useSearchParams();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = () => { api("my/orders/").then(setOrders).catch((e) => setError(e.message)); };
  useEffect(load, []);

  async function cancel(o: Order) {
    setError("");
    try {
      await api(`my/orders/${o.id}/cancel/`, { method: "POST" });
      setMessage(`${o.number} cancelled.${Number(o.paid) > 0 ? " Your payment is refunded." : ""}`);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  const placed = params.get("placed");

  return (
    <div className="stack">
      <PageHeader title="My orders" subtitle="Track your orders and payments"
        actions={<Link to="/shop"><button><Icon name="cart" size={16} /> Shop</button></Link>} />
      {placed && !message && <Alert type="success">Thank you! Order {placed} is placed. The branch will confirm it soon.</Alert>}
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      <div className="card">
        {!orders ? <Loading /> : orders.length === 0 ? <Empty icon="cart" title="No orders yet" text="Your orders will show here." /> :
          orders.map((o) => (
            <div key={o.id} className="order-card">
              <div className="row-between">
                <div><strong>{o.number}</strong> <span className="muted">· {dateTime(o.created_at)} · {o.branch_name}</span></div>
                <div className="flex">
                  <span className={`badge ${BADGE[o.payment_status]}`}>{o.payment_status}</span>
                  <strong>{money(o.total)}</strong>
                </div>
              </div>
              <OrderSteps status={o.status} />
              <table className="mini-table"><tbody>
                {o.items.map((i) => <tr key={i.id}><td>{i.quantity} × {i.product_name}</td><td className="num">{money(i.line_total)}</td></tr>)}
                <tr><td className="muted">Delivery</td><td className="num">{Number(o.delivery_fee) ? money(o.delivery_fee) : "Free"}</td></tr>
              </tbody></table>
              <div className="row-between">
                <small className="muted">{o.payment_method_label} · to {o.delivery_address}, {o.delivery_city}
                  {o.cancel_reason ? ` · ${o.cancel_reason}` : ""}{Number(o.refunded) > 0 ? ` · refunded ${money(o.refunded)}` : ""}</small>
                {(o.status === "pending" || o.status === "confirmed") &&
                  <button className="secondary small" onClick={() => cancel(o)}><Icon name="x" size={14} /> Cancel order</button>}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
