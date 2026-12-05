import { useEffect, useMemo, useState } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, Modal, PageHeader, Pager, SearchBox, StatCard, initials, usePaged } from "../components/ui";

type Address = { id: number; label: string; line: string; city: string; is_default: boolean };
type Customer = { id: number; username: string; email: string; first_name: string; last_name: string; phone: string;
  is_active: boolean; last_login: string | null; created_at: string; addresses: Address[]; orders_count: number; total_spent: string };

export default function Customers() {
  const isSuper = currentUser().role === "super_admin";
  const [rows, setRows] = useState<Customer[] | null>(null);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = () => { api("customers/").then(setRows).catch((e) => setError(e.message)); };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((c) => !q || [c.username, c.email, c.first_name, c.last_name, c.phone].some((v) => v.toLowerCase().includes(q)));
  }, [rows, search]);
  const paged = usePaged(shown, 12);

  async function toggle(c: Customer) {
    try {
      await api(`customers/${c.id}/${c.is_active ? "deactivate" : "activate"}/`, { method: "POST" });
      setMessage(`${c.username} ${c.is_active ? "blocked (logged out everywhere)" : "unblocked"}.`);
      setViewing(null);
      load();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="stack">
      <PageHeader title="Customers" subtitle={isSuper ? "People who registered in the online shop" : "Customers who ordered from your branch"}
        actions={<button className="secondary" disabled={!shown.length} onClick={() => downloadCsv("customers", shown, [
          ["Username", (c) => c.username], ["Name", (c) => `${c.first_name} ${c.last_name}`], ["Email", (c) => c.email], ["Phone", (c) => c.phone],
          ["City", (c) => c.addresses[0]?.city ?? ""], ["Orders", (c) => c.orders_count], ["Spent", (c) => c.total_spent], ["Status", (c) => (c.is_active ? "Active" : "Blocked")], ["Registered", (c) => new Date(c.created_at).toLocaleDateString("en-GB")]])}>
          <Icon name="download" size={16} /> Export CSV</button>} />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      <div className="grid cols-3">
        <StatCard label="Customers" value={rows?.length ?? "-"} icon="users" tone="primary" />
        <StatCard label="Active" value={rows?.filter((c) => c.is_active).length ?? "-"} icon="checkCircle" tone="success" />
        <StatCard label="Blocked" value={rows?.filter((c) => !c.is_active).length ?? "-"} icon="ban" tone="danger" />
      </div>
      <div className="card">
        <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search name, username, email or phone" /></div>
        {!rows ? <Loading /> : shown.length === 0 ? <Empty icon="users" title="No customers found" /> : (
          <>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Customer</th><th>Phone</th><th>City</th><th>Orders</th><th>Spent</th><th>Registered</th><th>Status</th><th></th></tr></thead>
              <tbody>{paged.rows.map((c) => (
                <tr key={c.id}>
                  <td><div className="flex"><div className="avatar">{initials(c.first_name, c.last_name, c.username)}</div>
                    <div><strong>{c.first_name} {c.last_name}</strong><span className="cell-sub">{c.username} · {c.email}</span></div></div></td>
                  <td>{c.phone || "-"}</td>
                  <td>{c.addresses.find((a) => a.is_default)?.city ?? "-"}</td>
                  <td>{c.orders_count}</td>
                  <td className="num">{money(c.total_spent)}</td>
                  <td>{dateTime(c.created_at)}</td>
                  <td>{c.is_active ? <span className="badge success">Active</span> : <span className="badge danger">Blocked</span>}</td>
                  <td className="actions"><button className="secondary small" onClick={() => setViewing(c)}>View</button></td>
                </tr>
              ))}</tbody>
            </table></div>
            <Pager {...paged} />
          </>
        )}
      </div>
      {viewing && (
        <Modal title={`${viewing.first_name} ${viewing.last_name}`} onClose={() => setViewing(null)}
          footer={<><button className="secondary" onClick={() => setViewing(null)}>Close</button>
            {isSuper && <button className={viewing.is_active ? "danger" : ""} onClick={() => toggle(viewing)}>{viewing.is_active ? "Block account" : "Unblock account"}</button>}</>}>
          <ul className="list">
            <li><div className="grow"><small>Username</small><div className="title">{viewing.username}</div></div></li>
            <li><div className="grow"><small>Email</small><div className="title">{viewing.email}</div></div></li>
            <li><div className="grow"><small>Phone</small><div className="title">{viewing.phone || "-"}</div></div></li>
            <li><div className="grow"><small>Last login</small><div className="title">{dateTime(viewing.last_login)}</div></div></li>
            {viewing.addresses.map((a) => (
              <li key={a.id}><div className="grow"><small>{a.label}{a.is_default ? " (default)" : ""}</small><div className="title">{a.line}, {a.city}</div></div></li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}
