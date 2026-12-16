"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useTranslation } from "@/lib/i18n";
import { CustomerLogin, customerCall as call } from "@/components/explore/CustomerLogin";

interface Me { phone: string; name: string }
interface Row { id: string; bookingNumber: string; date: string; time: string; status: "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"; service: string; price: number | null; placeName: string; barberName: string; href: string; canCancel: boolean; paidOnline: string | null }

const statusStyle: Record<Row["status"], string> = {
  CONFIRMED: "bg-green-100 text-green-800", COMPLETED: "bg-zinc-100 text-zinc-700", CANCELLED: "bg-red-100 text-red-700", NO_SHOW: "bg-amber-100 text-amber-800",
};

/** Log in with a mobile number (SMS code) and see / cancel your bookings at every shop. */
export function AccountClient() {
  const { t } = useTranslation();
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);

  const refreshMe = useCallback(async () => {
    try { setMe(await call<Me>("/api/customer/me")); } catch { setMe(null); } finally { setChecking(false); }
  }, []);
  useEffect(() => { void refreshMe(); }, [refreshMe]);

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="flex items-center gap-2 py-4">
        <Link href="/explore" aria-label={t("exBack")}><Button variant="ghost" size="icon"><ArrowLeft className="size-5" aria-hidden /></Button></Link>
        <h1 className="text-xl font-bold">{t("exAccount")}</h1>
      </header>
      {checking ? <p className="py-10 text-center text-sm text-zinc-500">{t("loading")}</p> : me ? <Bookings me={me} onLogout={() => setMe(null)} onName={(name) => setMe({ ...me, name })} /> : <CustomerLogin onDone={refreshMe} />}
    </main>
  );
}

function Bookings({ me, onLogout, onName }: { me: Me; onLogout: () => void; onName: (n: string) => void }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState(me.name);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setRows(await call<Row[]>("/api/customer/bookings")); setError(""); } catch (e) { setError((e as Error).message); setRows([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const cancel = async (r: Row) => {
    if (!window.confirm(t("exCancelAsk"))) return;
    setBusyId(r.id);
    try {
      await call(`/api/customer/bookings/${r.id}/cancel`, { method: "POST" });
      toast.add({ title: t("exCancelled"), type: "success" });
      await load();
    } catch (e) { toast.add({ title: (e as Error).message, type: "error" }); } finally { setBusyId(""); }
  };

  const saveName = async () => {
    try { const d = await call<Me>("/api/customer/me", { method: "PATCH", body: JSON.stringify({ name }) }); onName(d.name); toast.add({ title: t("lstSaved"), type: "success" }); }
    catch (e) { toast.add({ title: (e as Error).message, type: "error" }); }
  };

  const logout = async () => { await call("/api/customer/logout", { method: "POST" }).catch(() => {}); onLogout(); };

  const upcoming = (rows || []).filter((r) => r.status === "CONFIRMED");
  const past = (rows || []).filter((r) => r.status !== "CONFIRMED");

  const card = (r: Row) => (
    <li key={r.id} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{r.placeName}</p>
          {r.barberName && <p className="text-xs text-zinc-500">{t("exWith").replace("{name}", r.barberName)}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle[r.status]}`}>{t(`exStatus${r.status}` as "exStatusCONFIRMED")}</span>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-sm"><Calendar className="size-4 text-zinc-400" aria-hidden />{r.date} · {r.time}</p>
      {(r.service || r.price !== null) && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{r.service}{r.price !== null ? ` · ₹${r.price}` : ""}{r.paidOnline !== null ? ` · ${r.paidOnline === "NONE" ? t("payPaid") : t("payRefunded")}` : ""}</p>}
      <p className="mt-1 text-xs text-zinc-500">{t("exBookingId")}: {r.bookingNumber}</p>
      <div className="mt-3 flex gap-2">
        {r.canCancel && <Button variant="destructive" size="sm" disabled={busyId === r.id} onClick={() => cancel(r)}>{t("exCancel")}</Button>}
        {r.href && r.status !== "CONFIRMED" && <Link href={r.href}><Button variant="outline" size="sm">{t("exBookAgain")}</Button></Link>}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-sm text-zinc-500">{t("exLoggedInAs").replace("{phone}", me.phone)}</p>
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("exYourName")} aria-label={t("exYourName")} />
          <Button variant="outline" disabled={name.trim().length < 2 || name.trim() === me.name} onClick={saveName}>{t("exSaveName")}</Button>
        </div>
        <Button variant="ghost" size="sm" onClick={logout}>{t("exLogout")}</Button>
      </section>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {rows === null ? <p className="text-center text-sm text-zinc-500">{t("loading")}</p> : (
        <>
          <section>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">{t("exUpcoming")}</h2>
            {upcoming.length ? <ul className="space-y-3">{upcoming.map(card)}</ul> : (
              <div className="rounded-2xl border border-dashed border-zinc-300 p-5 text-center dark:border-zinc-700">
                <p className="text-sm text-zinc-500">{t("exNoUpcoming")}</p>
                <Link href="/explore"><Button className="mt-3">{t("exFindBarber")}</Button></Link>
              </div>
            )}
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">{t("exPast")}</h2>
            {past.length ? <ul className="space-y-3">{past.map(card)}</ul> : <p className="text-sm text-zinc-500">{t("exNoPast")}</p>}
          </section>
        </>
      )}
    </div>
  );
}
