"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useTranslation } from "@/lib/i18n";
import { catalogueApi, type CatalogueScope } from "@/lib/catalogueClient";
import { formatRupees } from "@/lib/money";

interface Payout { gateway: boolean; linked: boolean; status: "PENDING" | "ACTIVE" | "SUSPENDED"; acceptOnline: boolean; commissionPercent: number }
interface Earnings { totals: { count: number; grossPaise: number; commissionPaise: number; netPaise: number }; recent: { _id: string; serviceName: string; customerName: string; amountPaise: number; shopPaise: number; paidAt?: string; refundStatus: string }[] }

/** The owner's online payments: whether they are on, what the commission is, and what came in. Hidden for staff (owner only) and until the platform has switched payments on. */
export function PaymentsCard({ scope, className }: { scope: CatalogueScope; className?: string }) {
  const { t } = useTranslation();
  const [p, setP] = useState<Payout | null>(null);
  const [e, setE] = useState<Earnings | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([catalogueApi<Payout>("GET", "/api/barber/payouts", scope), catalogueApi<Earnings>("GET", "/api/barber/payments", scope)])
      .then(([a, b]) => { if (alive) { setP(a); setE(b); setHidden(false); } })
      .catch(() => { if (alive) setHidden(true); }); // staff or a temporary error: show nothing rather than an error box
    return () => { alive = false; };
  }, [scope]);

  if (hidden || !p || !p.gateway) return null;

  const toggle = async (acceptOnline: boolean) => {
    setBusy(true);
    try { setP(await catalogueApi<Payout>("PUT", "/api/barber/payouts", scope, { acceptOnline })); }
    catch (err) { toast.add({ title: t("ownCouldNotSave"), description: (err as Error).message, type: "error" }); }
    finally { setBusy(false); }
  };

  const ready = p.linked && p.status === "ACTIVE";
  return (
    <section className={`${className ?? ""} space-y-4`} aria-labelledby="payments-heading">
      <h2 id="payments-heading" className="text-lg font-semibold">{t("pyTitle")}</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("pyIntro")}</p>
      {!p.linked && <p className="rounded-lg bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-800">{t("pyNotSet")}</p>}
      {p.linked && p.status === "PENDING" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("pyPending")}</p>}
      {p.linked && p.status === "SUSPENDED" && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t("pySuspended")}</p>}

      <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <input type="checkbox" className="mt-1 size-5" checked={p.acceptOnline} disabled={busy || (!ready && !p.acceptOnline)} onChange={(ev) => toggle(ev.target.checked)} />
        <span>
          <span className="block text-sm font-medium">{t("pyAccept")}</span>
          <span className="block text-xs text-zinc-500">{p.acceptOnline ? t("pyAcceptOn") : t("pyAcceptOff")}</span>
        </span>
      </label>
      <p className="text-xs text-zinc-500">{t("pyCommission").replace("{pct}", String(p.commissionPercent))}</p>

      {e && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("pyEarnings")}</h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[[t("pyGross"), e.totals.grossPaise], [t("pyFee"), e.totals.commissionPaise], [t("pyYours"), e.totals.netPaise]].map(([label, v]) => (
              <div key={String(label)} className="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-800"><div className="text-xs text-zinc-500">{label}</div><div className="font-semibold">{formatRupees(Number(v))}</div></div>
            ))}
          </div>
          {e.recent.length === 0 ? <p className="text-sm text-zinc-500">{t("pyNone")}</p> : (
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {e.recent.slice(0, 10).map((r) => (
                <li key={r._id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">{r.customerName} · {r.serviceName}</span>
                  <span className={r.refundStatus === "NONE" ? "shrink-0 font-medium" : "shrink-0 text-zinc-400 line-through"}>{formatRupees(r.shopPaise)}{r.refundStatus !== "NONE" ? ` ${t("pyRefunded")}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
