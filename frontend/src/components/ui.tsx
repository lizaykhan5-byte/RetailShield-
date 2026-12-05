import { useEffect, useState } from "react";
import type { ReactNode } from "react";

const paths: Record<string, string> = {
  dashboard: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  box: "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8",
  transfer: "M7 7h13l-4-4M17 17H4l4 4",
  cart: "M3 3h2l2.4 12.2a2 2 0 0 0 2 1.8h8.2a2 2 0 0 0 2-1.6L21 8H6M9 21h.01M18 21h.01",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  building: "M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  shieldCheck: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  database: "M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  log: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8M8 9h2",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  plus: "M12 5v14M5 12h14",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  menu: "M3 6h18M3 12h18M3 18h18",
  alert: "M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  check: "M20 6L9 17l-5-5",
  checkCircle: "M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3",
  x: "M18 6L6 18M6 6l12 12",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  mail: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeOff: "M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M1 1l22 22M14.1 14.1a3 3 0 1 1-4.2-4.2",
  refresh: "M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0 0 20.5 15",
  left: "M15 18l-6-6 6-6",
  right: "M9 18l6-6-6-6",
  key: "M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  trash: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
  money: "M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  trend: "M23 6l-9.5 9.5-5-5L1 18M17 6h6v6",
  truck: "M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  ban: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.9 4.9l14.2 14.2",
  filter: "M22 3H2l8 9.5V19l4 2v-8.5z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  report: "M3 3v18h18M7 16v-5M12 16V8M17 16v-8",
  printer: "M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z",
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? paths.box} />
    </svg>
  );
}

export function Logo() {
  return <div className="brand-logo"><Icon name="shieldCheck" size={20} /></div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · RetailShield AI`;
  }, [title]);
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function StatCard(props: { label: string; value: ReactNode; icon: string; tone?: string; hint?: ReactNode }) {
  return (
    <div className="card stat">
      <div className={`stat-icon tone-${props.tone ?? "primary"}`}><Icon name={props.icon} size={20} /></div>
      <div>
        <div className="stat-label">{props.label}</div>
        <div className="stat-value">{props.value}</div>
        {props.hint && <div className="stat-hint">{props.hint}</div>}
      </div>
    </div>
  );
}

export function Alert({ type, children, onClose }: { type: "success" | "error" | "info" | "warning"; children: ReactNode; onClose?: () => void }) {
  const icon = { success: "checkCircle", error: "alert", info: "shield", warning: "alert" }[type];
  return (
    <div className={`alert ${type}`} role={type === "error" ? "alert" : "status"}>
      <Icon name={icon} />
      <div className="grow">{children}</div>
      {onClose && <button onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>}
    </div>
  );
}

export function Messages({ message, error, clear }: { message: string; error: string; clear: () => void }) {
  if (!message && !error) return null;
  return error ? <Alert type="error" onClose={clear}>{error}</Alert> : <Alert type="success" onClose={clear}>{message}</Alert>;
}

export function Empty({ icon = "box", title, text }: { icon?: string; title: string; text?: string }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={22} /></div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="card-body stack">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />)}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="search">
      <Icon name="search" size={16} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`card modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="ghost small icon-only" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function PasswordInput(props: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string; id?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input id={props.id} type={show ? "text" : "password"} value={props.value} placeholder={props.placeholder}
        autoComplete={props.autoComplete} onChange={(e) => props.onChange(e.target.value)} required />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
        <Icon name={show ? "eyeOff" : "eye"} size={16} />
      </button>
    </div>
  );
}

export function PasswordStrength({ password }: { password: string }) {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) && password.length >= 10) score++;
  const words = ["Too short", "Weak", "Fair", "Good", "Strong"];
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className={`strength s${score}`}><i /><i /><i /><i /></div>
      <span className="hint">{password ? words[score] : "At least 8 characters, not common, not only numbers."}</span>
    </div>
  );
}

export function usePaged<T>(rows: T[], size = 10) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  return { page: current, pages, setPage, total: rows.length, size, rows: rows.slice((current - 1) * size, current * size) };
}

export function Pager({ page, pages, setPage, total, size }: { page: number; pages: number; setPage: (p: number) => void; total: number; size: number }) {
  if (total === 0) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  return (
    <div className="pager">
      <span>Showing {from}-{to} of {total}</span>
      <div className="pages">
        <button className="secondary small icon-only" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><Icon name="left" size={16} /></button>
        <span>Page {page} of {pages}</span>
        <button className="secondary small icon-only" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><Icon name="right" size={16} /></button>
      </div>
    </div>
  );
}

export function BarList({ data, format }: { data: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bars">
      {data.map((d) => (
        <div className="bar-row" key={d.label}>
          <span className="label" title={d.label}>{d.label}</span>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(d.value / max) * 100}%` }} /></div>
          <span className="value">{format(d.value)}{d.sub && <span className="cell-sub">{d.sub}</span>}</span>
        </div>
      ))}
    </div>
  );
}

export function ColumnChart({ data, names = ["successful", "failed"], format = (v: number) => String(Math.round(v)), title = "Logins in the last 7 days" }: {
  data: { label: string; a: number; b: number }[]; names?: [string, string]; format?: (v: number) => string; title?: string;
}) {
  const W = 560, H = 200, pad = 58, base = H - 24;
  const max = Math.max(4, ...data.map((d) => Math.max(d.a, d.b)));
  const slot = (W - pad) / data.length;
  const bw = Math.min(16, slot / 3);
  const y = (v: number) => base - (v / max) * (base - 12);
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line className="axis" x1={pad} x2={W} y1={y(max * t)} y2={y(max * t)} strokeDasharray={t ? "3 4" : ""} />
            <text x={pad - 6} y={y(max * t) + 4} textAnchor="end">{format(max * t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad + i * slot + slot / 2;
          return (
            <g key={d.label}>
              <rect x={x - bw - 1} y={y(d.a)} width={bw} height={base - y(d.a)} rx="3" fill="var(--chart-1)"><title>{`${d.label}: ${format(d.a)} ${names[0]}`}</title></rect>
              <rect x={x + 1} y={y(d.b)} width={bw} height={base - y(d.b)} rx="3" fill="var(--chart-2)"><title>{`${d.label}: ${format(d.b)} ${names[1]}`}</title></rect>
              {(data.length <= 7 || i % 2 === 0) && <text x={x} y={H - 6} textAnchor="middle">{d.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function initials(first: string, last: string, username: string) {
  const text = `${first?.[0] ?? ""}${last?.[0] ?? ""}`.trim();
  return (text || username?.slice(0, 2) || "?").toUpperCase();
}
