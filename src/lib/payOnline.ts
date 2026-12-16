"use client";

/** Browser side of paying for a booking: opens Razorpay's window and reports what came of it. */

interface RazorpayResponse { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
interface RazorpayOptions {
  key: string; order_id: string; amount: number; currency: string; name: string; description: string;
  prefill: { name: string; contact: string }; theme?: { color: string };
  handler: (r: RazorpayResponse) => void;
  modal: { ondismiss: () => void; confirm_close?: boolean };
}
interface RazorpayInstance { open(): void; on(event: string, cb: (r: unknown) => void): void }
declare global { interface Window { Razorpay?: new (o: RazorpayOptions) => RazorpayInstance } }

let loading: Promise<void> | null = null;
function loadRazorpay(): Promise<void> {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "https://checkout.razorpay.com/v1/checkout.js";
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => { loading = null; reject(new Error("Could not load the payment window. Please check your internet and try again.")); };
      document.head.appendChild(el);
    });
  }
  return loading;
}

async function post<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T | null; message: string; code: string }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  return { ok: res.ok && !!json?.success, status: res.status, data: json?.data ?? null, message: json?.error?.message || "", code: json?.error?.code || "" };
}

export interface PaidBooking { bookingNumber: string; date: string; startTime: string; endTime: string }
export type PayResult =
  | { kind: "confirmed"; booking: PaidBooking; amountPaise: number; serviceName: string }
  | { kind: "dismissed" }
  | { kind: "refunded"; message: string }
  | { kind: "error"; message: string; code: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GENERIC = "Something went wrong with the payment. If money was taken it will be refunded automatically.";

/** Holds the seat, opens the payment window, confirms the result with the server (and waits for the bank if it is slow). */
export async function payForBooking(p: { slotId: string; serviceId: string; shopSlug?: string; name: string; brandColor?: string }): Promise<PayResult> {
  const start = await post<{ orderId: string; keyId: string; amountPaise: number; currency: string; businessName: string; description: string; prefill: { name: string; contact: string } }>(
    "/api/customer/payments/checkout", { slotId: p.slotId, serviceId: p.serviceId, name: p.name, ...(p.shopSlug ? { shopSlug: p.shopSlug } : {}) });
  if (!start.ok || !start.data) return { kind: "error", message: start.message || GENERIC, code: start.code };
  const o = start.data;

  try { await loadRazorpay(); } catch (e) {
    await post("/api/customer/payments/cancel", { orderId: o.orderId });
    return { kind: "error", message: (e as Error).message, code: "SCRIPT" };
  }

  const paid = await new Promise<RazorpayResponse | null>((resolve) => {
    let done = false;
    const rzp = new window.Razorpay!({
      key: o.keyId, order_id: o.orderId, amount: o.amountPaise, currency: o.currency, name: o.businessName, description: o.description, prefill: o.prefill,
      ...(p.brandColor ? { theme: { color: p.brandColor } } : {}),
      handler: (r) => { done = true; resolve(r); },
      modal: { ondismiss: () => { if (!done) resolve(null); } },
    });
    rzp.open();
  });

  if (!paid) {
    await post("/api/customer/payments/cancel", { orderId: o.orderId }); // free the seat right away
    return { kind: "dismissed" };
  }

  const v = await post<{ status: string; booking?: PaidBooking; message?: string }>("/api/customer/payments/verify", paid);
  let status = v.data?.status;
  let booking = v.data?.booking;
  // Slow bank / webhook still working: ask a few times. The money is safe either way: it is either booked or refunded.
  for (let i = 0; i < 12 && (!v.ok || status === "PROCESSING" || status === "CONFIRMED_ALREADY") && !booking; i++) {
    await sleep(2500);
    const s = await fetch(`/api/customer/payments/status?orderId=${encodeURIComponent(o.orderId)}`).then((r) => r.json()).catch(() => null);
    status = s?.data?.status; booking = s?.data?.booking ?? undefined;
    if (status === "CONFIRMED" || status === "REFUNDED") break;
  }
  if (booking && (status === "CONFIRMED" || status === "CONFIRMED_ALREADY")) return { kind: "confirmed", booking, amountPaise: o.amountPaise, serviceName: o.description };
  if (status === "REFUNDED") return { kind: "refunded", message: v.data?.message || "We could not complete your booking, so your payment is being refunded in full." };
  return { kind: "error", message: "We are still confirming your payment. Please check My bookings in a minute. If no booking appears, your money is refunded automatically.", code: "PENDING" };
}
