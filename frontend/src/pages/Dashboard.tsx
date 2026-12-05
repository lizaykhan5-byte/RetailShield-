import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, currentUser, dateTime, money, roleLabel, shortMoney } from "../api";
import { Alert, BarList, ColumnChart, Empty, Icon, Loading, PageHeader, StatCard } from "../components/ui";

type Data = {
  low_stock_level: number;
  cards: {
    products: number; stock_units: number; stock_value: number; low_stock: number;
    pending_transfers: number; open_orders: number; active_users: number;
  };
  stock_by_branch: { branch: string; units: number; value: number; items: number }[];
  low_stock_items: { id: number; name: string; sku: string; stock: number; branch: string }[];
  orders_by_status: Record<string, number>;
  sales: {
    today: Totals; last_30_days: Totals;
    per_day: { day: string; revenue: number; profit: number }[];
    top_products: { name: string; revenue: number; units: number }[];
    by_branch: { branch: string; revenue: number; profit: number }[];
  };
  security?: {
    failed_logins_24h: number; blocked_24h: number; denied_24h: number;
    logins_7d: { day: string; ok: number; failed: number }[];
  };
  online: { pending: number; to_send: number; shipped: number; orders_30d: number; revenue_30d: number };
  overview?: { branches: number; open_branches: number; staff_users: number; customers: number; orders: number };
  recent_activity?: { id: number; timestamp: string; username: string; action: string; details: string }[];
};

type Totals = { revenue: number; profit: number; units: number; count: number };

const isBad = (a: string) => ["FAILED", "BLOCKED", "DENIED", "RATE_LIMITED"].some((w) => a.includes(w));

export default function Dashboard() {
  const user = currentUser();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("dashboard/").then(setData).catch((e) => setError(e.message));
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="stack">
      <PageHeader
        title={`${greeting}, ${user.first_name || user.username}`}
        subtitle={`${roleLabel[user.role]} · ${user.branch} · here is what is happening today.`}
        actions={<Link to="/products"><button><Icon name="box" size={16} /> Manage stock</button></Link>}
      />
      {error && <Alert type="error">{error}</Alert>}
      {!data ? (
        <div className="card"><Loading rows={5} /></div>
      ) : (
        <>
          {data.overview && (
            <div className="grid cols-4">
              <StatCard label="Branches" value={data.overview.branches} icon="building" tone="primary" hint={`${data.overview.open_branches} open`} />
              <StatCard label="Staff users" value={data.overview.staff_users} icon="users" tone="info" hint="admins, staff and cashiers" />
              <StatCard label="Customers" value={data.overview.customers} icon="user" tone="success" hint={<Link to="/customers">View customers</Link>} />
              <StatCard label="Online orders" value={data.overview.orders} icon="truck" tone="warning" hint="all time, all branches" />
            </div>
          )}
          <div className="grid cols-4">
            <StatCard label="Stock value" value={money(data.cards.stock_value)} icon="money" tone="primary"
              hint={`${data.cards.stock_units.toLocaleString()} units in stock`} />
            <StatCard label="Products" value={data.cards.products} icon="box" tone="info"
              hint={user.role === "super_admin" ? "across all branches" : `in ${user.branch}`} />
            <StatCard label="Low stock" value={data.cards.low_stock} icon="alert" tone={data.cards.low_stock ? "warning" : "success"}
              hint={`below ${data.low_stock_level} units`} />
            <StatCard label="Pending transfers" value={data.cards.pending_transfers} icon="transfer" tone="success"
              hint={`${data.cards.open_orders} open purchase orders`} />
          </div>

          <div className="grid cols-4">
            <StatCard label="New online orders" value={data.online.pending} icon="alert" tone={data.online.pending ? "warning" : "success"}
              hint={<Link to="/orders">Open Online Orders</Link>} />
            <StatCard label="To pack and send" value={data.online.to_send} icon="box" tone="info" />
            <StatCard label="On the way" value={data.online.shipped} icon="truck" tone="primary" />
            <StatCard label="Online sales, 30 days" value={money(data.online.revenue_30d)} icon="cart" tone="success"
              hint={`${data.online.orders_30d} orders`} />
          </div>
          <div className="grid cols-3">
            <StatCard label="Revenue today" value={money(data.sales.today.revenue)} icon="trend" tone="success"
              hint={`${data.sales.today.count} sales · ${money(data.sales.today.profit)} profit`} />
            <StatCard label="Revenue, last 30 days" value={money(data.sales.last_30_days.revenue)} icon="money" tone="primary"
              hint={`${data.sales.last_30_days.count.toLocaleString()} sales · ${data.sales.last_30_days.units.toLocaleString()} units`} />
            <StatCard label="Profit, last 30 days" value={money(data.sales.last_30_days.profit)} icon="checkCircle" tone="info"
              hint={data.sales.last_30_days.revenue ? `${((data.sales.last_30_days.profit / data.sales.last_30_days.revenue) * 100).toFixed(1)}% margin` : "no sales yet"} />
          </div>

          <div className="grid main-side">
            <div className="card">
              <div className="card-header">
                <div><h2>Revenue and profit, last 14 days</h2><p>Money in from sales, and what is left after cost</p></div>
                <div className="legend">
                  <span><i style={{ background: "var(--chart-1)" }} /> Revenue</span>
                  <span><i style={{ background: "var(--chart-2)" }} /> Profit</span>
                </div>
              </div>
              <ColumnChart title="Revenue and profit, last 14 days" names={["revenue", "profit"]} format={shortMoney}
                data={data.sales.per_day.map((d) => ({ label: d.day, a: d.revenue, b: d.profit }))} />
            </div>
            <div className="card">
              <div className="card-header">
                <div><h2>Top products</h2><p>By revenue, last 30 days</p></div>
                <Link to="/sales" style={{ fontSize: 13 }}>All sales</Link>
              </div>
              {data.sales.top_products.length ? (
                <BarList format={shortMoney} data={data.sales.top_products.map((p) => ({ label: p.name, value: p.revenue, sub: `${p.units} sold` }))} />
              ) : <Empty icon="trend" title="No sales yet" />}
            </div>
          </div>

          <div className="grid main-side">
            <div className="card">
              <div className="card-header">
                <div><h2>Stock value by branch</h2><p>Price × units in stock, per branch</p></div>
              </div>
              {data.stock_by_branch.length ? (
                <BarList format={money} data={data.stock_by_branch.map((b) => ({ label: b.branch, value: b.value, sub: `${b.units} units` }))} />
              ) : <Empty title="No products yet" />}
              {data.sales.by_branch.length > 1 && (
                <>
                  <div className="card-header" style={{ borderTop: "1px solid var(--border)" }}>
                    <div><h2>Revenue by branch</h2><p>Last 30 days</p></div>
                  </div>
                  <BarList format={money} data={data.sales.by_branch.map((b) => ({ label: b.branch, value: b.revenue, sub: `${money(b.profit)} profit` }))} />
                </>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div><h2>Low stock alerts</h2><p>Reorder these soon</p></div>
                <span className="badge warning">{data.cards.low_stock}</span>
              </div>
              {data.low_stock_items.length ? (
                <ul className="list">
                  {data.low_stock_items.map((p) => (
                    <li key={p.id}>
                      <span className="dot danger" />
                      <div className="grow">
                        <div className="title">{p.name}</div>
                        <small>{p.sku} · {p.branch}</small>
                      </div>
                      <span className="text-danger">{p.stock} left</span>
                    </li>
                  ))}
                </ul>
              ) : <Empty icon="checkCircle" title="All stock levels are fine" />}
            </div>
          </div>

          {data.security && (
            <>
              <div className="grid cols-3">
                <StatCard label="Failed logins (24h)" value={data.security.failed_logins_24h} icon="lock"
                  tone={data.security.failed_logins_24h ? "danger" : "success"} />
                <StatCard label="Blocked / rate-limited (24h)" value={data.security.blocked_24h} icon="ban"
                  tone={data.security.blocked_24h ? "danger" : "success"} />
                <StatCard label="Access denied (24h)" value={data.security.denied_24h} icon="shield"
                  tone={data.security.denied_24h ? "warning" : "success"} hint={`${data.cards.active_users} active users`} />
              </div>
              <div className="grid main-side">
                <div className="card">
                  <div className="card-header">
                    <div><h2>Sign-ins, last 7 days</h2><p>Successful vs failed logins</p></div>
                    <div className="legend">
                      <span><i style={{ background: "var(--chart-1)" }} /> Successful</span>
                      <span><i style={{ background: "var(--chart-2)" }} /> Failed</span>
                    </div>
                  </div>
                  <ColumnChart data={data.security.logins_7d.map((d) => ({ label: d.day, a: d.ok, b: d.failed }))} />
                </div>
                <div className="card">
                  <div className="card-header">
                    <div><h2>Recent activity</h2><p>From the audit log</p></div>
                    <Link to="/audit-logs" style={{ fontSize: 13 }}>View all</Link>
                  </div>
                  <ul className="list">
                    {data.recent_activity?.map((l) => (
                      <li key={l.id}>
                        <span className={`dot ${isBad(l.action) ? "danger" : "success"}`} />
                        <div className="grow">
                          <div className="title">{l.action.replaceAll("_", " ").toLowerCase()}</div>
                          <small>{l.username} · {dateTime(l.timestamp)}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
