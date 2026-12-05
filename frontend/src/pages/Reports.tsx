import { useEffect, useMemo, useState } from "react";
import { api, currentUser, dateTime, money } from "../api";
import { downloadCsv } from "../csv";
import { Empty, Icon, Loading, Messages, PageHeader, Pager, SearchBox, usePaged } from "../components/ui";

type Column = { key: string; label: string; type: "text" | "number" | "money" | "date" };
type Report = { name: string; title: string; days: number; scope: string; generated_at: string; columns: Column[];
  rows: Record<string, string | number | null>[]; summary: { label: string; value: string | number; type?: string }[] };

const PERIODS = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]] as const;

function show(value: unknown, type: string) {
  if (value === null || value === undefined || value === "") return "-";
  if (type === "money") return money(value as number);
  if (type === "date") return String(value).length === 10 ? new Date(String(value)).toLocaleDateString("en-GB") : dateTime(String(value));
  if (type === "number") return Number(value).toLocaleString();
  return String(value);
}

export default function Reports() {
  const user = currentUser();
  const [list, setList] = useState<{ name: string; title: string }[]>([]);
  const [name, setName] = useState("sales");
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<Report | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { api("reports/").then(setList).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setReport(null);
    api(`reports/${name}/?days=${days}`).then(setReport).catch((e) => setError(e.message));
  }, [name, days]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (report?.rows ?? []).filter((r) => !q || Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [report, search]);
  const paged = usePaged(shown, 25);

  function exportCsv() {
    if (!report) return;
    downloadCsv(report.name + "_report", shown, report.columns.map((c) => [c.label, (r: Record<string, unknown>) => r[c.key]] as [string, (r: Record<string, unknown>) => unknown]));
  }

  return (
    <div className="stack">
      <PageHeader title="Reports" subtitle={user.role === "super_admin" ? "Reports for every branch" : `Reports for ${user.branch}`}
        actions={<>
          <button className="secondary" onClick={exportCsv} disabled={!shown.length}><Icon name="download" size={16} /> Export CSV</button>
          <button className="secondary" onClick={() => window.print()} disabled={!report}><Icon name="printer" size={16} /> Print / PDF</button>
        </>} />
      <Messages message="" error={error} clear={() => setError("")} />
      <div className="card">
        <div className="toolbar">
          <select value={name} onChange={(e) => { setName(e.target.value); setSearch(""); }} aria-label="Report">
            {list.map((r) => <option key={r.name} value={r.name}>{r.title}</option>)}
          </select>
          <div className="segmented">
            {PERIODS.map(([d, label]) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{label}</button>)}
          </div>
          <SearchBox value={search} onChange={setSearch} placeholder="Search in this report" />
        </div>
        {!report ? <Loading rows={6} /> : (
          <>
            <div className="card-header"><div><h2>{report.title}</h2></div></div>
            <div className="report-meta">
              <span>{report.scope}</span><span>Last {report.days} days</span>
              <span>Made {dateTime(report.generated_at)} by {user.username}</span><span>{shown.length} rows</span>
            </div>
            <div className="summary-strip">
              {report.summary.map((s) => <div key={s.label}><small>{s.label}</small><strong>{s.type === "money" ? money(s.value) : s.value}</strong></div>)}
            </div>
            {shown.length === 0 ? <Empty icon="report" title="Nothing in this period" text="Try a longer period." /> : (
              <>
                <div className="table-wrap"><table className="table">
                  <thead><tr>{report.columns.map((c) => <th key={c.key} className={c.type === "money" || c.type === "number" ? "num" : ""}>{c.label}</th>)}</tr></thead>
                  <tbody>{paged.rows.map((r, i) => (
                    <tr key={i}>{report.columns.map((c) => (
                      <td key={c.key} className={c.type === "money" || c.type === "number" ? "num" : ""}>{show(r[c.key], c.type)}</td>
                    ))}</tr>
                  ))}</tbody>
                </table></div>
                <div className="no-print"><Pager {...paged} /></div>
                <p className="print-only muted" style={{ padding: "8px 16px" }}>Printed page shows the first {paged.rows.length} rows. Export CSV for all rows.</p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
