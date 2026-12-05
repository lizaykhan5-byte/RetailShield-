import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, money } from "../api";
import { METHODS } from "../Orders";
import { Empty, Icon, Loading, Messages, PageHeader } from "../components/ui";
import { Thumb } from "./Products";

type Line = { id: number; quantity: number; line_total: string; available: boolean;
  product: { id: number; name: string; image_url: string; price: string; stock: number } };
type Cart = { items: Line[]; branch: { id: number; name: string } | null; subtotal: string; delivery_fee: string;
  total: string; free_delivery_from: string; count: number };
type Address = { id: number; label: string; line: string; city: string; is_default: boolean };

export default function CartPage() {
  const navigate = useNavigate();
  const [cart, setCart] = useState<Cart | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [address, setAddress] = useState(0);
  const [method, setMethod] = useState("cod");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("cart/").then(setCart).catch((e) => setError(e.message));
    api("my/addresses/").then((a: Address[]) => {
      setAddresses(a);
      setAddress((a.find((x) => x.is_default) ?? a[0])?.id ?? 0);
    }).catch(() => {});
  }, []);

  async function change(line: Line, quantity: number) {
    setError("");
    try {
      setCart(await api(`cart/${line.id}/`, quantity > 0
        ? { method: "PATCH", body: JSON.stringify({ quantity }) } : { method: "DELETE" }));
    } catch (err) { setError((err as Error).message); }
  }

  async function placeOrder() {
    setBusy(true);
    setError("");
    try {
      const order = await api("checkout/", { method: "POST", body: JSON.stringify({ address, payment_method: method, note }) });
      navigate(`/my-orders?placed=${order.number}`);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  const freeFrom = Number(cart?.free_delivery_from ?? 0);
  const allAvailable = cart?.items.every((l) => l.available) ?? false;

  return (
    <div className="stack">
      <PageHeader title="Your cart" subtitle={cart?.branch ? `Delivered from ${cart.branch.name}` : "Products you want to buy"}
        actions={<Link to="/shop"><button className="secondary"><Icon name="left" size={16} /> Continue shopping</button></Link>} />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      {!cart ? <div className="card"><Loading /></div> : cart.items.length === 0 ? (
        <div className="card"><Empty icon="cart" title="Your cart is empty" text="Open the shop and add some products." /></div>
      ) : (
        <div className="grid main-side top">
          <div className="card">
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Product</th><th>Price</th><th>Quantity</th><th>Total</th><th></th></tr></thead>
              <tbody>{cart.items.map((l) => (
                <tr key={l.id}>
                  <td><div className="flex"><Thumb p={l.product} />
                    <div><strong>{l.product.name}</strong>
                      {!l.available && <span className="cell-sub" style={{ color: "var(--danger)" }}>Only {l.product.stock} available</span>}</div></div></td>
                  <td className="num">{money(l.product.price)}</td>
                  <td><input className="qty" type="number" min={1} max={50} value={l.quantity} aria-label={`Quantity of ${l.product.name}`}
                    onChange={(e) => change(l, Math.max(1, Number(e.target.value) || 1))} /></td>
                  <td className="num"><strong>{money(l.line_total)}</strong></td>
                  <td className="actions"><button className="secondary small icon-only" onClick={() => change(l, 0)} aria-label={`Remove ${l.product.name}`}><Icon name="trash" size={14} /></button></td>
                </tr>
              ))}</tbody>
            </table></div>
            <div className="card-body">
              <button className="ghost small" onClick={async () => { setCart(await api("cart/", { method: "DELETE" })); setMessage("Cart emptied."); }}>
                <Icon name="trash" size={14} /> Empty cart</button>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><div><h2>Checkout</h2><p>{cart.count} items</p></div></div>
            <div className="card-body stack">
              <div className="field">
                <label htmlFor="addr">Deliver to</label>
                {addresses.length === 0
                  ? <p className="muted">You have no address yet. <Link to="/account">Add one in My account</Link>.</p>
                  : <select id="addr" value={address} onChange={(e) => setAddress(Number(e.target.value))}>
                    {addresses.map((a) => <option key={a.id} value={a.id}>{a.label}: {a.line}, {a.city}</option>)}
                  </select>}
              </div>
              <div className="field">
                <label>Payment</label>
                <div className="stack" style={{ gap: 8 }}>
                  {METHODS.map((m) => (
                    <label key={m.id} className={`pay-option ${method === m.id ? "on" : ""}`}>
                      <input type="radio" name="method" checked={method === m.id} onChange={() => setMethod(m.id)} />
                      <span><strong>{m.label}</strong><small>{m.hint}</small></span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="field"><label htmlFor="note">Note for the rider (optional)</label>
                <input id="note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ring the bell twice" /></div>
              <div>
                <div className="summary-row"><span>Products</span><span>{money(cart.subtotal)}</span></div>
                <div className="summary-row"><span>Delivery</span><span>{Number(cart.delivery_fee) ? money(cart.delivery_fee) : "Free"}</span></div>
                {Number(cart.delivery_fee) > 0 && <small className="muted">Free delivery from {money(freeFrom)}</small>}
                <div className="summary-row total"><span>Total</span><span>{money(cart.total)}</span></div>
              </div>
              <button onClick={placeOrder} disabled={busy || !address || !allAvailable}>
                <Icon name="check" size={16} /> {busy ? "Placing order..." : `Place order (${money(cart.total)})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
