"use client";

import { useState } from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { formatRupees } from "@/lib/money";

const fetcher = (url: string) => fetch(url).then((r) => r.json());
const card = "rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900";

interface Totals { count: number; grossPaise: number; commissionPaise: number; shopPaise: number }
interface Row { id: string; status: string; service: string; customer: string; phone: string; amountPaise: number; commissionPaise: number; shopPaise: number; refundStatus: string; refundReason: string; shop: string; createdAt: string; paidAt?: string }
interface Account { id: string; ownerType: "BARBER" | "SHOP"; name: string; slug: string; razorpayAccountId: string; status: string; acceptOnline: boolean; commissionPercent: number | null; note: string }

const badge: Record<string, string> = { PAID: "bg-green-100 text-green-800", CREATED: "bg-amber-100 text-amber-800", EXPIRED: "bg-zinc-100 text-zinc-600", FAILED: "bg-red-100 text-red-700" };

export default function AdminPaymentsPage() {
  const [page, setPage] = useState(1);
  const pay = useSWR(`/api/admin/payments?page=${page}`, fetcher, { refreshInterval: 30_000 });
  const accounts = useSWR("/api/admin/payouts", fetcher);
  const d = pay.data?.success ? pay.data.data as { thisMonth: Totals; allTime: Totals; refundsToCheck: number; rows: Row[]; pagination: { pages: number; total: number } } : null;
  const a = accounts.data?.success ? accounts.data.data as { defaultPercent: number; accounts: Account[] } : null;

  const [form, setForm] = useState({ ownerType: "SHOP" as "SHOP" | "BARBER", slug: "", razorpayAccountId: "", status: "ACTIVE", commissionPercent: "", note: "" });
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/payouts", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerType: form.ownerType, slug: form.slug.trim(), status: form.status,
          ...(form.razorpayAccountId.trim() ? { razorpayAccountId: form.razorpayAccountId.trim() } : {}),
          commissionPercent: form.commissionPercent.trim() === "" ? null : Number(form.commissionPercent),
          ...(form.note.trim() ? { note: form.note.trim() } : {}),
        }),
      });
      const json = await res.json();
      toast.add({ title: json.success ? "Saved" : "Error", description: json.success ? `Payout account saved for ${json.data.name}.` : json.error?.message, type: json.success ? "success" : "error" });
      if (json.success) { accounts.mutate(); setForm((f) => ({ ...f, slug: "", razorpayAccountId: "", note: "" })); }
    } finally { setSaving(false); }
  };

  const tile = (label: string, t: Totals | undefined, strong = false) => (
    <div className={card}>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className={`mt-1 font-bold ${strong ? "text-3xl text-green-600" : "text-2xl"}`}>{formatRupees(t?.commissionPaise ?? 0)}</p>
      <p className="mt-1 text-xs text-zinc-500">our commission · {t?.count ?? 0} bookings · customers paid {formatRupees(t?.grossPaise ?? 0)} · shops got {formatRupees(t?.shopPaise ?? 0)}</p>
    </div>
  );

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">Payments</h1>
        <p className="mt-2 text-zinc-500">Online payments from the customer app, and the commission the platform earns. Money is split by Razorpay when the customer pays; this page is the record.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {tile("This month", d?.thisMonth, true)}
        {tile("All time", d?.allTime)}
      </div>
      {!!d?.refundsToCheck && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">{d.refundsToCheck} refund(s) are pending or failed. They are retried every few minutes; check the Razorpay dashboard if this number does not go down.</p>}

      <section className={card}>
        <h2 className="text-lg font-semibold">Shop payout accounts</h2>
        <p className="mt-1 text-sm text-zinc-500">Create each shop&apos;s <strong>linked account</strong> in the Razorpay dashboard (Route → Linked accounts), finish its KYC there, then record its <code>acc_…</code> id here and set it Active. The shop can then switch &quot;Accept online payments&quot; on. Default commission: <strong>{a?.defaultPercent ?? 3}%</strong>.</p>
        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-6">
          <div className="space-y-1.5 sm:col-span-1"><Label htmlFor="po-type">Type</Label>
            <select id="po-type" className="h-11 w-full rounded-lg border border-input bg-transparent px-2 text-base" value={form.ownerType} onChange={(e) => setForm({ ...form, ownerType: e.target.value as "SHOP" | "BARBER" })}><option value="SHOP">Shop</option><option value="BARBER">Solo barber</option></select></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-slug">Link name (the part after /s/ or /b/)</Label><Input id="po-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} required /></div>
          <div className="space-y-1.5 sm:col-span-3"><Label htmlFor="po-acc">Razorpay account id</Label><Input id="po-acc" placeholder="acc_XXXXXXXXXXXXXX" value={form.razorpayAccountId} onChange={(e) => setForm({ ...form, razorpayAccountId: e.target.value })} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-status">Status</Label>
            <select id="po-status" className="h-11 w-full rounded-lg border border-input bg-transparent px-2 text-base" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="ACTIVE">Active</option><option value="PENDING">Pending (KYC not done)</option><option value="SUSPENDED">Suspended</option></select></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-pct">Commission % (blank = default)</Label><Input id="po-pct" inputMode="decimal" placeholder={String(a?.defaultPercent ?? 3)} value={form.commissionPercent} onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-note">Note</Label><Input id="po-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          <div className="sm:col-span-6"><Button type="submit" disabled={saving || !form.slug.trim()}>{saving ? "Saving…" : "Save payout account"}</Button></div>
        </form>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b text-zinc-500"><th className="py-2 pr-3">Shop</th><th className="pr-3">Account</th><th className="pr-3">Status</th><th className="pr-3">Online</th><th className="pr-3">Commission</th></tr></thead>
            <tbody>
              {(a?.accounts ?? []).map((x) => (
                <tr key={x.id} className="border-b last:border-0">
                  <td className="py-2 pr-3"><span className="font-medium">{x.name}</span> <span className="text-xs text-zinc-500">{x.ownerType === "SHOP" ? "shop" : "solo"} · {x.slug}</span></td>
                  <td className="pr-3 font-mono text-xs">{x.razorpayAccountId || "-"}</td>
                  <td className="pr-3">{x.status}</td>
                  <td className="pr-3">{x.acceptOnline ? "On" : "Off"}</td>
                  <td className="pr-3">{x.commissionPercent === null ? `${a?.defaultPercent ?? 3}% (default)` : `${x.commissionPercent}%`}</td>
                </tr>
              ))}
              {a && a.accounts.length === 0 && <tr><td colSpan={5} className="py-4 text-zinc-500">No payout accounts yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Payments</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b text-zinc-500"><th className="py-2 pr-3">When</th><th className="pr-3">Shop</th><th className="pr-3">Customer</th><th className="pr-3">Service</th><th className="pr-3 text-right">Paid</th><th className="pr-3 text-right">Commission</th><th className="pr-3 text-right">Shop</th><th>Status</th></tr></thead>
            <tbody>
              {(d?.rows ?? []).map((r) => (
                <tr key={r.id} className="border-b last:border-0 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{format(new Date(r.paidAt || r.createdAt), "d MMM, h:mm a")}</td>
                  <td className="pr-3">{r.shop}</td>
                  <td className="pr-3">{r.customer}<div className="text-xs text-zinc-500">{r.phone}</div></td>
                  <td className="pr-3">{r.service}</td>
                  <td className="pr-3 text-right">{formatRupees(r.amountPaise)}</td>
                  <td className="pr-3 text-right">{formatRupees(r.commissionPaise)}</td>
                  <td className="pr-3 text-right">{formatRupees(r.shopPaise)}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge[r.status] || ""}`}>{r.status}</span>{r.refundStatus !== "NONE" && <div className="mt-1 text-xs text-zinc-500">refund {r.refundStatus.toLowerCase()}{r.refundReason ? `: ${r.refundReason}` : ""}</div>}</td>
                </tr>
              ))}
              {d && d.rows.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-zinc-500">No online payments yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {d && d.pagination.pages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-zinc-500">Page {page} of {d.pagination.pages}</span>
            <Button variant="outline" size="sm" disabled={page >= d.pagination.pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </section>
    </div>
  );
}
