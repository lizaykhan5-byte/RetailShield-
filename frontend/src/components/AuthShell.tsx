import type { ReactNode } from "react";
import { Icon, Logo } from "./ui";

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="brand"><Logo /><div><strong>RetailShield AI</strong><span>Multi-branch retail management</span></div></div>
        <div>
          <h2>Run every branch from one secure platform.</h2>
          <p>Inventory, sales, online orders, stock transfers and procurement in one place, protected by enterprise-grade security.</p>
          <ul>
            <li><span><Icon name="building" size={16} /></span> Role-based access with complete branch isolation</li>
            <li><span><Icon name="lock" size={16} /></span> Securely hashed passwords and automatic account lockout</li>
            <li><span><Icon name="log" size={16} /></span> Tamper-proof audit trail for every action</li>
            <li><span><Icon name="database" size={16} /></span> Automated backups with verified restore</li>
          </ul>
        </div>
        <small style={{ color: "#64748b" }}>© 2026 RetailShield AI · Secure retail operations</small>
      </section>
      <section className="auth-panel">
        <div className="auth-card">{children}</div>
      </section>
    </div>
  );
}
