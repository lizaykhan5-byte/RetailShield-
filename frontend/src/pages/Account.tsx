import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, currentUser, dateTime, money } from "../api";
import { BADGE } from "../Orders";
import type { Order } from "../Orders";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, StatCard } from "../components/ui";

type Address = { id: number; label: string; line: string; city: string; phone: string; is_default: boolean };
type Me = { username: string; email: string; first_name: string; last_name: string; phone: string; created_at: string };
type Activity = { id: number; timestamp: string; action: string; ip_address: string };

const emptyAddress = { label: "Home", line: "", city: "", phone: "", is_default: false };

export default function Account() {
  const user = currentUser();
  const [me, setMe] = useState<Me | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [cartCount, setCartCount] = useState(0);
  const [phone, setPhone] = useState("");
  const [editing, setEditing] = useState<(typeof emptyAddress & { id?: number }) | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function load() {
    api("my/profile/").then((m) => { setMe(m); setPhone(m.phone); }).catch((e) => setError(e.message));
    api("my/addresses/").then(setAddresses).catch((e) => setError(e.message));
    api("my/activity/").then(setActivity).catch(() => {});
    api("my/orders/").then(setOrders).catch(() => {});
    api("cart/").then((c) => setCartCount(c.count)).catch(() => {});
  }
  useEffect(load, []);

  async function savePhone(e: FormEvent) {
    e.preventDefault();
    try {
      await api("my/profile/", { method: "PATCH", body: JSON.stringify({ phone }) });
      setMessage("Phone number saved.");
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function saveAddress(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError("");
    const { id, ...body } = editing;
    try {
      await api(id ? `my/addresses/${id}/` : "my/addresses/", { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
      setMessage(id ? "Address updated." : "Address added.");
      setEditing(null);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  async function remove(a: Address) {
    try {
      await api(`my/addresses/${a.id}/`, { method: "DELETE" });
      setMessage(`${a.label} address deleted.`);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="stack">
      <PageHeader title={`Hello, ${user.first_name || user.username}`} subtitle="Your RetailShield customer account"
        actions={<><Link to="/profile"><button className="secondary"><Icon name="key" size={16} /> Name, email & password</button></Link>
          <Link to="/shop"><button><Icon name="cart" size={16} /> Shop now</button></Link></>} />
      <Messages message={message} error={editing ? "" : error} clear={() => { setMessage(""); setError(""); }} />

      <div className="grid cols-4">
        <StatCard label="My orders" value={orders?.length ?? "-"} icon="truck" tone="primary"
          hint={orders ? `${orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length} on the way` : ""} />
        <StatCard label="Total spent" value={orders ? money(orders.filter((o) => o.status !== "cancelled").reduce((t, o) => t + Number(o.total), 0)) : "-"} icon="money" tone="success" />
        <StatCard label="In my cart" value={cartCount} icon="cart" tone="warning" hint={<Link to="/cart">Open cart</Link>} />
        <StatCard label="Member since" value={me ? new Date(me.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "-"} icon="user" tone="primary" />
      </div>

      <div className="card">
        <div className="card-header"><div><h2>Recent orders</h2><p>Your last 5 orders</p></div><Link to="/my-orders"><button className="secondary small">All orders</button></Link></div>
        {!orders ? <Loading /> : orders.length === 0 ? <Empty icon="cart" title="No orders yet" text="Open the shop to place your first order." /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Order</th><th>Date</th><th>Branch</th><th>Status</th><th>Payment</th><th>Total</th></tr></thead>
            <tbody>{orders.slice(0, 5).map((o) => (
              <tr key={o.id}><td><strong>{o.number}</strong></td><td>{dateTime(o.created_at)}</td><td>{o.branch_name}</td>
                <td><span className={`badge ${BADGE[o.status]}`}>{o.status_label}</span></td>
                <td><span className={`badge ${BADGE[o.payment_status]}`}>{o.payment_status}</span></td>
                <td className="num"><strong>{money(o.total)}</strong></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <div className="grid main-side">
        <div className="card">
          <div className="card-header">
            <div><h2>Delivery addresses</h2><p>Used when you place an order</p></div>
            <button className="small" onClick={() => { setError(""); setEditing({ ...emptyAddress }); }}><Icon name="plus" size={14} /> Add address</button>
          </div>
          {!addresses ? <Loading /> : addresses.length === 0 ? <Empty icon="building" title="No addresses yet" /> : (
            <ul className="list">
              {addresses.map((a) => (
                <li key={a.id}>
                  <span className={`dot ${a.is_default ? "success" : ""}`} />
                  <div className="grow">
                    <div className="title">{a.label} {a.is_default && <span className="badge success">Default</span>}</div>
                    <small>{a.line}, {a.city}{a.phone ? ` · ${a.phone}` : ""}</small>
                  </div>
                  <button className="secondary small icon-only" onClick={() => { setError(""); setEditing({ ...a }); }} aria-label={`Edit ${a.label}`}><Icon name="edit" size={14} /></button>
                  <button className="secondary small icon-only" onClick={() => remove(a)} aria-label={`Delete ${a.label}`}><Icon name="trash" size={14} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-header"><div><h2>Phone number</h2><p>For delivery updates</p></div></div>
          <form className="card-body stack" onSubmit={savePhone}>
            <div className="field"><label htmlFor="phone">Phone</label><input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300-1234567" /></div>
            <button type="submit" className="secondary">Save phone</button>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><div><h2>Account activity</h2><p>Your recent sign-ins and changes, with IP address</p></div></div>
        {activity.length === 0 ? <Empty icon="log" title="No activity yet" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>When</th><th>What</th><th>IP address</th></tr></thead>
            <tbody>{activity.map((a) => (
              <tr key={a.id}><td>{dateTime(a.timestamp)}</td><td>{a.action.replaceAll("_", " ").toLowerCase()}</td><td className="mono">{a.ip_address}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      {editing && (
        <Modal title={editing.id ? "Edit address" : "Add address"} onClose={() => setEditing(null)}
          footer={<><button className="secondary" onClick={() => setEditing(null)}>Cancel</button><button type="submit" form="addr-form">Save</button></>}>
          {error && <Messages message="" error={error} clear={() => setError("")} />}
          <form id="addr-form" className="form-grid" onSubmit={saveAddress}>
            <div className="field"><label>Label</label><input value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} required placeholder="Home, Office..." /></div>
            <div className="field"><label>City</label><input value={editing.city} onChange={(e) => setEditing({ ...editing, city: e.target.value })} required /></div>
            <div className="field full"><label>Address</label><input value={editing.line} onChange={(e) => setEditing({ ...editing, line: e.target.value })} required placeholder="House, street, area" /></div>
            <div className="field"><label>Phone</label><input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></div>
            <label className="check"><input type="checkbox" checked={editing.is_default} onChange={(e) => setEditing({ ...editing, is_default: e.target.checked })} /> Default address</label>
          </form>
        </Modal>
      )}
    </div>
  );
}
