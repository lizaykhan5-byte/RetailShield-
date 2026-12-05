import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, dateTime } from "../api";
import { Icon } from "./ui";

type Note = { id: number; kind: string; title: string; message: string; link: string; is_read: boolean; created_at: string };
const ICON: Record<string, string> = { order: "cart", stock: "alert", transfer: "transfer", backup: "database", security: "shield", account: "user" };

export default function Bell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Note[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api("notifications/").then((r) => { setUnread(r.unread); setItems(r.results); }).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function read(body: object) {
    const r = await api("notifications/read/", { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    if (r) { setUnread(r.unread); setItems(r.results); }
  }

  function openNote(n: Note) {
    if (!n.is_read) read({ id: n.id });
    setOpen(false);
    if (n.link.startsWith("/")) navigate(n.link);
  }

  return (
    <div className="bell" ref={box}>
      <button className="ghost icon-only" onClick={() => { setOpen(!open); if (!open) load(); }} aria-label={`Notifications, ${unread} unread`} title="Notifications">
        <Icon name="bell" />
        {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="card bell-menu" role="dialog" aria-label="Notifications">
          <div className="row-between bell-head">
            <strong>Notifications</strong>
            {unread > 0 && <button className="ghost small" onClick={() => read({})}>Mark all read</button>}
          </div>
          {items.length === 0 ? <p className="muted" style={{ padding: "16px" }}>Nothing new.</p> : (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id} className={n.is_read ? "" : "unread"} onClick={() => openNote(n)}>
                  <span className={`bell-icon ${n.kind}`}><Icon name={ICON[n.kind] ?? "bell"} size={15} /></span>
                  <div className="grow">
                    <div className="title">{n.title}</div>
                    {n.message && <small>{n.message}</small>}
                    <small className="muted">{dateTime(n.created_at)}</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
