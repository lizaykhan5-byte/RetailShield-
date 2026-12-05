import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { currentUser } from "./api";
import Layout from "./components/Layout";
import AuditLogs from "./pages/AuditLogs";
import Backups from "./pages/Backups";
import Branches from "./pages/Branches";
import Dashboard from "./pages/Dashboard";
import ForgotPassword from "./pages/ForgotPassword";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Procurement from "./pages/Procurement";
import Products from "./pages/Products";
import Profile from "./pages/Profile";
import ResetPassword from "./pages/ResetPassword";
import Sales from "./pages/Sales";
import Account from "./pages/Account";
import Categories from "./pages/Categories";
import Company from "./pages/Company";
import Customers from "./pages/Customers";
import Inventory from "./pages/Inventory";
import Register from "./pages/Register";
import Transfers from "./pages/Transfers";
import Users from "./pages/Users";
import Shop from "./pages/Shop";
import CartPage from "./pages/Cart";
import MyOrders from "./pages/MyOrders";
import Orders from "./pages/Orders";
import Payments from "./pages/Payments";
import Reports from "./pages/Reports";
import Security from "./pages/Security";
import "./App.css";

function Only({ roles, children }: { roles: string[]; children: ReactNode }) {
  return roles.includes(currentUser().role) ? children : <Navigate to="/dashboard" />;
}

const ADMINS = ["super_admin", "branch_admin"];

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/register" element={<Register />} />
        <Route path="/reset/:uid/:token" element={<ResetPassword />} />
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/account" element={<Account />} />
          <Route path="/customers" element={<Only roles={ADMINS}><Customers /></Only>} />
          <Route path="/company" element={<Only roles={["super_admin"]}><Company /></Only>} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/my-orders" element={<MyOrders />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/security" element={<Only roles={["super_admin"]}><Security /></Only>} />
          <Route path="/products" element={<Products />} />
          <Route path="/transfers" element={<Transfers />} />
          <Route path="/procurement" element={<Procurement />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/users" element={<Only roles={ADMINS}><Users /></Only>} />
          <Route path="/audit-logs" element={<Only roles={["super_admin"]}><AuditLogs /></Only>} />
          <Route path="/branches" element={<Only roles={["super_admin"]}><Branches /></Only>} />
          <Route path="/backups" element={<Only roles={["super_admin"]}><Backups /></Only>} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/" element={<Navigate to="/dashboard" />} />
      </Routes>
    </BrowserRouter>
  );
}
