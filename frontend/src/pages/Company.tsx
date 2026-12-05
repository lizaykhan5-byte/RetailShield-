import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import { Icon, Loading, Messages, PageHeader, StatCard } from "../components/ui";

type Company = { name: string; legal_name: string; registration_no: string; email: string; phone: string; address: string; website: string; created_at: string };
type Branch = { id: number; name: string; city: string; is_active: boolean };

const FIELDS: [keyof Company, string, string][] = [["name", "Company name", ""], ["legal_name", "Legal name", "e.g. RetailShield AI (Pvt) Ltd"],
  ["registration_no", "Registration / NTN no.", ""], ["email", "Email", ""], ["phone", "Phone", ""], ["website", "Website", ""], ["address", "Head office address", ""]];

export default function CompanyPage() {
  const [company, setCompany] = useState<Company | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("company/").then(setCompany).catch((e) => setError(e.message));
    api("branches/").then(setBranches).catch(() => {});
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!company) return;
    setError("");
    try {
      const { created_at: _created, ...body } = company;
      setCompany(await api("company/", { method: "PATCH", body: JSON.stringify(body) }));
      setMessage("Company profile saved.");
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <div className="stack">
      <PageHeader title="Company" subtitle="The company that owns all branches. Shown on reports." />
      <Messages message={message} error={error} clear={() => { setMessage(""); setError(""); }} />
      <div className="grid cols-3">
        <StatCard label="Branches" value={branches.length} icon="building" tone="primary" hint={`${branches.filter((b) => b.is_active).length} open`} />
        <StatCard label="Cities" value={new Set(branches.map((b) => b.city.toLowerCase())).size} icon="building" tone="info" />
        <StatCard label="Registered" value={company ? new Date(company.created_at).toLocaleDateString("en-GB") : "-"} icon="checkCircle" tone="success" />
      </div>
      <div className="card">
        <div className="card-header"><div><h2>Company profile</h2><p>Only the Super Admin can change this. Every change is logged.</p></div></div>
        {!company ? <Loading /> : (
          <form className="card-body form-grid" onSubmit={save}>
            {FIELDS.map(([key, label, hint]) => (
              <div className={`field ${key === "address" ? "full" : ""}`} key={key}>
                <label htmlFor={key}>{label}</label>
                <input id={key} type={key === "email" ? "email" : "text"} value={company[key]} placeholder={hint}
                  onChange={(e) => setCompany({ ...company, [key]: e.target.value })} required={key === "name"} />
              </div>
            ))}
            <div className="full"><button type="submit"><Icon name="check" size={16} /> Save company</button></div>
          </form>
        )}
      </div>
    </div>
  );
}
