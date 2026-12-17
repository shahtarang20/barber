"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarX2, Check, ChevronRight, Clock, CreditCard, Hash, LogOut, Phone, Scissors, Store, UserRound } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { useTranslation } from "@/lib/i18n";
import { fromExplore } from "@/components/explore/BackToExplore";
import { CustomerLogin, customerCall as call } from "@/components/explore/CustomerLogin";

interface Me { phone: string; name: string }
interface Row { id: string; bookingNumber: string; date: string; time: string; status: "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"; service: string; price: number | null; placeName: string; barberName: string; href: string; canCancel: boolean; paidOnline: string | null; isPast: boolean }

const statusStyle: Record<Row["status"], string> = { CONFIRMED: "ix-green", COMPLETED: "ix-l2", CANCELLED: "ix-red", NO_SHOW: "ix-orange" };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "2026-12-17" → day number and month name for the date tile (no time-zone maths: the string is already the shop's local date). */
function dayParts(date: string): { d: string; m: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? { d: String(parseInt(m[3], 10)), m: MONTHS[parseInt(m[2], 10) - 1] || "" } : { d: "", m: "" };
}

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
    <main className="mx-auto max-w-[640px] px-4">
      <header className="pb-3 pt-14"><h1 className="ix-title">{t("exAccount")}</h1></header>
      {checking ? <div aria-hidden className="space-y-3 pt-2"><div className="ix-skel h-[132px] rounded-[20px]" /><div className="ix-skel h-[120px] rounded-[20px]" /></div>
        : me ? <Bookings me={me} onLogout={() => setMe(null)} onName={(name) => setMe({ ...me, name })} />
        : <CustomerLogin ios onDone={refreshMe} />}
    </main>
  );
}

function Bookings({ me, onLogout, onName }: { me: Me; onLogout: () => void; onName: (n: string) => void }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState(me.name);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  // A login that has expired (or was ended elsewhere) sends the customer back to the login box instead of showing errors.
  const expired = (e: unknown) => { if ((e as { status?: number }).status === 401) { onLogout(); return true; } return false; };

  const load = useCallback(async () => {
    try { setRows(await call<Row[]>("/api/customer/bookings")); setError(""); } catch (e) { if (expired(e)) return; setError((e as Error).message); setRows([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `expired` only calls onLogout
  }, []);
  useEffect(() => { void load(); }, [load]);

  const cancel = async (r: Row) => {
    if (!window.confirm(t("exCancelAsk"))) return;
    setBusyId(r.id);
    try {
      await call(`/api/customer/bookings/${r.id}/cancel`, { method: "POST" });
      toast.add({ title: t("exCancelled"), type: "success" });
      await load();
    } catch (e) { if (!expired(e)) toast.add({ title: (e as Error).message, type: "error" }); } finally { setBusyId(""); }
  };

  const saveName = async () => {
    try { const d = await call<Me>("/api/customer/me", { method: "PATCH", body: JSON.stringify({ name }) }); onName(d.name); toast.add({ title: t("lstSaved"), type: "success" }); }
    catch (e) { if (!expired(e)) toast.add({ title: (e as Error).message, type: "error" }); }
  };

  const logout = async () => { await call("/api/customer/logout", { method: "POST" }).catch(() => {}); onLogout(); };

  // The list arrives newest first. Upcoming reads best soonest first; a confirmed booking whose time has gone belongs under Past.
  const upcoming = (rows || []).filter((r) => r.status === "CONFIRMED" && !r.isPast).reverse();
  const past = (rows || []).filter((r) => r.status !== "CONFIRMED" || r.isPast);
  const phone = me.phone.replace(/^\+?91/, "");
  const nameChanged = name.trim().length >= 2 && name.trim() !== me.name;

  const card = (r: Row, i: number) => {
    const { d, m } = dayParts(r.date);
    const again = !!r.href && (r.status !== "CONFIRMED" || r.isPast);
    return (
      <li key={r.id} className={`ix-rise ix-card p-4 ${r.status === "CANCELLED" ? "opacity-70" : ""}`} style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
        <div className="flex gap-3.5">
          <div className="ix-fill flex size-[56px] shrink-0 flex-col items-center justify-center rounded-[14px] leading-none" aria-hidden>
            <span className="ix-red text-[11px] font-semibold tracking-wide">{m}</span>
            <span className="mt-0.5 text-[24px] font-semibold">{d}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="truncate text-[17px] font-semibold leading-snug">{r.placeName}</p>
              <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold ${statusStyle[r.status]}`}>
                {r.status === "CONFIRMED" ? <Check className="size-3.5" aria-hidden /> : r.status === "CANCELLED" ? <CalendarX2 className="size-3.5" aria-hidden /> : null}{t(`exStatus${r.status}` as "exStatusCONFIRMED")}
              </span>
            </div>
            {r.barberName && <p className="ix-l2 mt-0.5 flex items-center gap-1.5 text-[14px]"><Store className="size-[14px]" aria-hidden />{t("exWith").replace("{name}", r.barberName)}</p>}
            <p className="ix-l2 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
              <span className="inline-flex items-center gap-1.5"><Clock className="size-[14px]" aria-hidden />{r.time}</span>
              {r.service && <span className="inline-flex items-center gap-1.5"><Scissors className="size-[14px]" aria-hidden />{r.service}</span>}
            </p>
            {(r.price !== null || r.paidOnline !== null) && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-[15px]">
                {r.price !== null && <span className="font-semibold">₹{r.price}</span>}
                {r.paidOnline !== null && <span className="ix-fill ix-l2 inline-flex items-center gap-1 rounded-md px-2 py-[3px] text-[12px] font-medium"><CreditCard className="size-3" aria-hidden />{r.paidOnline === "NONE" ? t("payPaid") : t("payRefunded")}</span>}
              </p>
            )}
          </div>
        </div>
        <div className="ix-hair my-3" />
        <div className="flex items-center justify-between gap-3">
          <span className="ix-l2 inline-flex items-center gap-1 text-[13px]"><Hash className="size-3.5" aria-hidden />{r.bookingNumber}</span>
          {r.canCancel && <button type="button" disabled={busyId === r.id} onClick={() => cancel(r)} className="ix-pill ix-pill-gray ix-red ix-press min-h-9 text-[14px] disabled:opacity-50" style={{ color: "var(--ix-red)" }}>{t("exCancel")}</button>}
          {again && <Link href={fromExplore(r.href)} className="ix-pill ix-pill-gray ix-press min-h-9 text-[14px]">{t("exBookAgain")}</Link>}
        </div>
      </li>
    );
  };

  const heading = (text: string) => <h2 className="ix-l2 mb-2 px-1 text-[13px] font-medium uppercase tracking-wide">{text}</h2>;

  return (
    <div className="space-y-7">
      {/* grouped list, like Settings: name, number, log out */}
      <section aria-label="Account" className="ix-card overflow-hidden">
        <div className="flex min-h-[52px] items-center gap-3 px-4">
          <UserRound className="ix-l2 size-5 shrink-0" aria-hidden />
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("exYourName")} aria-label={t("exYourName")} enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === "Enter" && nameChanged) void saveName(); }} className="h-[52px] min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-[var(--ix-l3)]" />
          {nameChanged && <button type="button" onClick={saveName} className="ix-blue ix-press text-[17px] font-semibold">{t("exSaveName")}</button>}
        </div>
        <div className="ix-hair ml-12" />
        <div className="flex min-h-[52px] items-center gap-3 px-4">
          <Phone className="ix-l2 size-5 shrink-0" aria-hidden />
          <span className="flex-1 text-[17px]">+91 {phone}</span>
        </div>
        <div className="ix-hair ml-12" />
        <button type="button" onClick={logout} className="ix-press ix-red flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[17px]" style={{ color: "var(--ix-red)" }}>
          <LogOut className="size-5 shrink-0" aria-hidden />{t("exLogout")}
        </button>
      </section>

      {error && <p role="alert" className="ix-card ix-red px-4 py-3 text-[15px]">{error}</p>}
      {rows === null ? <div aria-hidden className="space-y-3"><div className="ix-skel h-[150px] rounded-[20px]" /><div className="ix-skel h-[150px] rounded-[20px]" /></div> : (
        <>
          <section>
            {heading(t("exUpcoming"))}
            {upcoming.length ? <ul className="space-y-3">{upcoming.map(card)}</ul> : (
              <div className="ix-card px-6 py-10 text-center">
                <span className="ix-fill ix-l2 mx-auto flex size-16 items-center justify-center rounded-full"><CalendarCheck className="size-8" aria-hidden /></span>
                <p className="ix-l2 mx-auto mt-4 max-w-xs text-[15px] leading-snug">{t("exNoUpcoming")}</p>
                <Link href="/explore" className="ix-pill ix-press mt-5">{t("exFindBarber")}<ChevronRight className="size-4" aria-hidden /></Link>
              </div>
            )}
          </section>
          <section>
            {heading(t("exPast"))}
            {past.length ? <ul className="space-y-3">{past.map(card)}</ul> : <p className="ix-l2 px-1 text-[15px]">{t("exNoPast")}</p>}
          </section>
        </>
      )}
    </div>
  );
}
