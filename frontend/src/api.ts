export async function api(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem("token");
  const res = await fetch(`/api/${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Token ${token}` } : {}),
      ...options.headers,
    },
  });
  if (res.status === 401 && token) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.href = "/login";
    throw new Error("Please log in again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const fieldErrors = Object.entries(body)
      .filter(([key]) => key !== "detail")
      .map(([key, value]) => `${key.replace("_", " ")}: ${[value].flat().join(" ")}`)
      .join(" | ");
    throw new Error(body.detail || fieldErrors || `Server error ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export type CurrentUser = {
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: "super_admin" | "branch_admin" | "staff" | "customer";
  branch: string;
};

export function currentUser(): CurrentUser {
  return JSON.parse(localStorage.getItem("user") ?? "{}");
}

export const roleLabel: Record<string, string> = {
  super_admin: "Super Admin",
  branch_admin: "Branch Admin",
  staff: "Staff",
  customer: "Customer",
};

export function money(value: number | string) {
  return "Rs " + Number(value).toLocaleString("en-PK", { maximumFractionDigits: 0 });
}

export function dateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function shortMoney(value: number) {
  if (value >= 1_000_000) return `Rs ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `Rs ${Math.round(value / 1_000)}k`;
  return `Rs ${Math.round(value)}`;
}
