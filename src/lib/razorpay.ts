import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A small Razorpay client: just the three calls this app makes, over plain HTTPS, plus the two signature checks.
 * (No SDK: it keeps the bundle small and every request is visible here.)
 *
 * RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET    API keys (use the test-mode pair until launch)
 * RAZORPAY_WEBHOOK_SECRET                  the secret typed into the Razorpay webhook settings
 * RAZORPAY_API_BASE                        only for tests that stand in for Razorpay
 */
export class RazorpayError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const base = () => (process.env.RAZORPAY_API_BASE || "https://api.razorpay.com").replace(/\/$/, "");
export const razorpayKeyId = () => process.env.RAZORPAY_KEY_ID || "";
export const paymentsConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET);

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret) throw new RazorpayError("Razorpay keys are not set.");
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: { code?: string; description?: string } }) | null;
  if (!res.ok || !json) throw new RazorpayError(json?.error?.description || `Razorpay answered ${res.status}`, res.status, json?.error?.code || "");
  return json;
}

export interface RzpOrder { id: string; amount: number; currency: string; status: string }

/** An order whose money is split on capture: `shopPaise` goes to the shop's linked account, the rest stays with the platform. */
export function createOrder(p: { amountPaise: number; receipt: string; accountId: string; shopPaise: number; notes: Record<string, string> }): Promise<RzpOrder> {
  return call<RzpOrder>("POST", "/v1/orders", {
    amount: p.amountPaise,
    currency: "INR",
    receipt: p.receipt,
    notes: p.notes,
    transfers: [{ account: p.accountId, amount: p.shopPaise, currency: "INR", notes: p.notes, on_hold: 0 }],
  });
}

export interface RzpRefund { id: string; amount: number; status: string }

/** Refunds a payment and takes the shop's share back with it (`reverse_all`), so the shop never keeps money for a cancelled visit. */
export function refundPayment(paymentId: string, amountPaise: number, receipt: string): Promise<RzpRefund> {
  return call<RzpRefund>("POST", `/v1/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: "normal", receipt, reverse_all: 1 });
}

export interface RzpPayment { id: string; order_id: string; amount: number; status: string; currency: string }
export const fetchPayment = (paymentId: string) => call<RzpPayment>("GET", `/v1/payments/${encodeURIComponent(paymentId)}`);

function safeHexEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** What the browser sends back after paying: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret = process.env.RAZORPAY_KEY_SECRET || ""): boolean {
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  return safeHexEqual(createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex"), signature);
}

/** What Razorpay sends to the webhook: HMAC-SHA256 of the RAW request body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret = process.env.RAZORPAY_WEBHOOK_SECRET || ""): boolean {
  if (!secret || !signature) return false;
  return safeHexEqual(createHmac("sha256", secret).update(rawBody).digest("hex"), signature);
}
