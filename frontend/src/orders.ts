export type OrderItem = { id: number; product: number; product_name: string; quantity: number; unit_price: string; line_total: string };
export type OrderPayment = { id: number; kind: "payment" | "refund"; method: string; amount: string; status: string; reference: string; created_at: string };
export type Order = {
  id: number; number: string; status: string; status_label: string; branch: number; branch_name: string;
  payment_method: string; payment_method_label: string; delivery_address: string; delivery_city: string; phone: string;
  note: string; subtotal: string; delivery_fee: string; total: string; cancel_reason: string; created_at: string; updated_at: string;
  items: OrderItem[]; payments: OrderPayment[]; paid: string; refunded: string; payment_status: string;
  customer_name?: string; customer_username?: string; customer_email?: string; handled_by?: string | null; cost?: string;
};

export const FLOW = ["pending", "confirmed", "packed", "shipped", "delivered"];
export const STEP_LABEL: Record<string, string> = {
  pending: "Pending", confirmed: "Confirmed", packed: "Packed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled",
};
export const NEXT_ACTION: Record<string, string> = {
  confirmed: "Confirm order", packed: "Mark packed", shipped: "Mark shipped", delivered: "Mark delivered",
};
export const BADGE: Record<string, string> = {
  pending: "pending", confirmed: "info", packed: "info", shipped: "primary", delivered: "success", cancelled: "danger",
  unpaid: "warning", "partly paid": "warning", paid: "success", refunded: "neutral", failed: "danger",
};
export const METHODS = [
  { id: "cod", label: "Cash on delivery", hint: "Pay the rider in cash when the order arrives." },
  { id: "bank_transfer", label: "Bank transfer", hint: "Send the money to our bank account. Staff mark it paid when it arrives." },
  { id: "card_demo", label: "Card (demo)", hint: "A pretend card payment for the demo. No card number is asked for or saved." },
];

export function nextStep(status: string) {
  const i = FLOW.indexOf(status);
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null;
}
