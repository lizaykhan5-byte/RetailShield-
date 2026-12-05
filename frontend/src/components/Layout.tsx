import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api, currentUser, roleLabel } from "../api";
import { applyTheme, getTheme } from "../theme";
import { Icon, Logo, initials } from "./ui";
import Bell from "./Bell";

type Item = { to: string; label: string; icon: string; show: boolean };

const CUSTOMER_PAGES = ["/account", "/profile", "/shop", "/cart", "/my-orders"];

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [theme, setTheme] = useState(getTheme());
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => setNavOpen(false), [location.pathname]);

  const token = localStorage.getItem("token");
  if (!token) return <Navigate to="/login" />;

  const user = currentUser();
  const isSuper = user.role === "super_admin";
  const isAdmin = isSuper || user.role === "branch_admin";
  const isCustomer = user.role === "customer";

  if (isCustomer && !CUSTOMER_PAGES.some((p) => location.pathname.startsWith(p))) return <Navigate to="/account" />;
  if (!isCustomer && ["/account", "/shop", "/cart", "/my-orders"].some((p) => location.pathname.startsWith(p))) return <Navigate to="/dashboard" />;

  const sections: { title: string; items: Item[] }[] = isCustomer ? [
    { title: "My shop", items: [
      { to: "/account", label: "My account", icon: "dashboard", show: true },
      { to: "/shop", label: "Shop", icon: "box", show: true },
      { to: "/cart", label: "Cart", icon: "cart", show: true },
      { to: "/my-orders", label: "My orders", icon: "truck", show: true },
    ] },
  ] : [
    { title: "Overview", items: [{ to: "/dashboard", label: "Dashboard", icon: "dashboard", show: true }] },
    {
      title: "Operations",
      items: [
        { to: "/sales", label: "Sales", icon: "trend", show: true },
        { to: "/orders", label: "Online Orders", icon: "truck", show: true },
        { to: "/payments", label: "Payments", icon: "money", show: true },
        { to: "/reports", label: "Reports", icon: "report", show: true },
        { to: "/products", label: "Products & Stock", icon: "box", show: true },
        { to: "/inventory", label: "Inventory History", icon: "refresh", show: true },
        { to: "/categories", label: "Categories", icon: "filter", show: true },
        { to: "/transfers", label: "Stock Transfers", icon: "transfer", show: true },
        { to: "/procurement", label: "Procurement", icon: "cart", show: true },
      ],
    },
    {
      title: "Administration",
      items: [
        { to: "/users", label: "Users", icon: "users", show: isAdmin },
        { to: "/customers", label: "Customers", icon: "user", show: isAdmin },
        { to: "/company", label: "Company", icon: "building", show: isSuper },
        { to: "/branches", label: "Branches", icon: "building", show: isSuper },
        { to: "/security", label: "Security Center", icon: "shield", show: isSuper },
        { to: "/audit-logs", label: "Audit Logs", icon: "log", show: isSuper },
        { to: "/backups", label: "Backup & Restore", icon: "database", show: isSuper },
      ],
    },
  ];

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setTheme(next);
  }

  async function logout() {
    await api("logout/", { method: "POST" }).catch(() => {});
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  }

  return (
    <div className={`layout ${navOpen ? "nav-open" : ""}`}>
      <aside className="sidebar" aria-label="Main menu">
        <div className="brand">
          <Logo />
          <div>
            <strong>RetailShield AI</strong>
            <span>Secure multi-branch retail</span>
          </div>
        </div>
        {sections.map((s) => {
          const items = s.items.filter((i) => i.show);
          if (items.length === 0) return null;
          return (
            <nav key={s.title}>
              <div className="nav-section">{s.title}</div>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} className="nav">
                  <Icon name={i.icon} /> {i.label}
                </NavLink>
              ))}
            </nav>
          );
        })}
        <div className="sidebar-footer">
          <NavLink to="/profile" className="user-chip">
            <div className="avatar">{initials(user.first_name, user.last_name, user.username)}</div>
            <div>
              {user.first_name ? `${user.first_name} ${user.last_name}` : user.username}
              <small>{roleLabel[user.role]} · My profile</small>
            </div>
          </NavLink>
          <button className="logout" onClick={logout}><Icon name="logout" /> Log out</button>
        </div>
      </aside>
      <div className="backdrop" onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="ghost icon-only menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu">
            <Icon name="menu" />
          </button>
          <span className="chip"><Icon name="building" size={14} /> {user.branch}</span>
          <span className="chip hide-sm"><Icon name="shield" size={14} /> {roleLabel[user.role]}</span>
          <div className="spacer" />
          <Bell />
          <button className="ghost icon-only" onClick={toggleTheme} aria-label="Switch light or dark mode" title="Light / dark mode">
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
