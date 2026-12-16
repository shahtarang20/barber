"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, LogOut, Scissors, Store } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { useTranslation } from "@/lib/i18n";
import { fromExplore } from "@/components/explore/BackToExplore";
import { CustomerLogin, customerCall as call } from "@/components/explore/CustomerLogin";

interface Me { phone: string; name: string }
interface Row { id: string; bookingNumber: string; date: string; time: string; status: "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"; service: string; price: number | null; placeName: string; barberName: string; href: string; canCancel: boolean; paidOnline: string | null; isPast: boolean }

const statusStyle: Record<Row["status"], string> = {
  CONFIRMED: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300", COMPLETED: "border-white/15 bg-white/5 text-[#f5ecd9]/70",
  CANCELLED: "border-red-400/30 bg-red-400/10 text-red-300", NO_SHOW: "border-amber-400/30 bg-amber-400/10 text-amber-300",
};
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "2026-12-17" → day number and month name for the ticket's date block (no time-zone maths: the string is already the shop's local date). */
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
    <main className="mx-auto max-w-2xl px-4">
      <header className="pb-4 pt-8">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#d4af6a]"><span className="h-px w-6 bg-[#d4af6a]/60" aria-hidden />BarberBook</p>
        <h1 className="ex-serif text-4xl font-bold"><span className="ex-gold-text">{t("exAccount")}</span></h1>
      </header>
      {checking ? <div aria-hidden className="space-y-3 pt-4"><div className="ex-skel h-24 rounded-3xl" /><div className="ex-skel h-32 rounded-3xl" /></div> : me ? <Bookings me={me} onLogout={() => setMe(null)} onName={(name) => setMe({ ...me, name })} /> : <CustomerLogin dark onDone={refreshMe} />}
    </main>
  );
}

function Bookings({ me, onLogout, onName }: { me: Me; onLogout: () => void; onName: (n: string) => void }) {
  const { t, language } = useTranslation();
  const caps = language === "en" ? "uppercase tracking-[0.2em]" : ""; // wide-spaced capitals only suit English letters
  // A login that has expired (or was ended elsewhere) sends the customer back to the login box instead of showing errors.
  const expired = (e: unknown) => { if ((e as { status?: number }).status === 401) { onLogout(); return true; } return false; };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState(me.name);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setRows(await call<Row[]>("/api/customer/bookings")); setError(""); } catch (e) { if (expired(e)) return; setError((e as Error).message); setRows([]); }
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

  const card = (r: Row, i: number) => {
    const { d, m } = dayParts(r.date);
    const dim = r.status === "CANCELLED" || r.status === "NO_SHOW";
    return (
      <li key={r.id} className={`ex-rise ex-glass relative flex overflow-hidden rounded-3xl ${dim ? "opacity-70" : ""}`} style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>
        <div className="flex w-[84px] shrink-0 flex-col items-center justify-center border-r border-dashed border-white/15 bg-black/20 px-2 py-5 text-center">
          <span className="text-[11px] font-semibold tracking-[0.2em] text-[#d4af6a]">{m}</span>
          <span className="ex-serif text-4xl font-bold leading-none text-[#f5ecd9]">{d}</span>
          <span className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#f5ecd9]/60"><Clock className="size-3" aria-hidden />{r.time}</span>
        </div>
        <div className="min-w-0 flex-1 p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="ex-serif truncate text-lg font-bold leading-tight">{r.placeName}</p>
            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle[r.status]}`}>{t(`exStatus${r.status}` as "exStatusCONFIRMED")}</span>
          </div>
          {r.barberName && <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#f5ecd9]/55"><Store className="size-3" aria-hidden />{t("exWith").replace("{name}", r.barberName)}</p>}
          {(r.service || r.price !== null) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#f5ecd9]/80">
              <span className="inline-flex items-center gap-1.5"><Scissors className="size-3.5 text-[#d4af6a]" aria-hidden />{r.service}</span>
              {r.price !== null && <span className="font-semibold text-[#e6c682]">₹{r.price}</span>}
              {r.paidOnline !== null && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.paidOnline === "NONE" ? "bg-emerald-400/10 text-emerald-300" : "bg-sky-400/10 text-sky-300"}`}>{r.paidOnline === "NONE" ? t("payPaid") : t("payRefunded")}</span>}
            </p>
          )}
          <p className="mt-2 text-[11px] tracking-wide text-[#f5ecd9]/40">{t("exBookingId")}: {r.bookingNumber}</p>
          {(r.canCancel || (r.href && (r.status !== "CONFIRMED" || r.isPast))) && (
            <div className="mt-3 flex gap-2">
              {r.canCancel && <button type="button" disabled={busyId === r.id} onClick={() => cancel(r)} className="h-9 rounded-full border border-red-400/35 bg-red-500/10 px-4 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50">{t("exCancel")}</button>}
              {r.href && (r.status !== "CONFIRMED" || r.isPast) && <Link href={fromExplore(r.href)} className="ex-gold-btn flex h-9 items-center rounded-full px-4 text-xs font-bold">{t("exBookAgain")}</Link>}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-7">
      <section className="ex-glass rounded-3xl p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="ex-serif flex size-12 shrink-0 items-center justify-center rounded-full ex-gold-btn text-xl font-bold">{(Array.from((me.name || me.phone).trim())[0] || "B").toLocaleUpperCase()}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{me.name || `+91 ${me.phone.replace(/^\+?91/, "")}`}</p>
              {me.name && <p className="text-xs text-[#f5ecd9]/50">+91 {me.phone.replace(/^\+?91/, "")}</p>}
            </div>
          </div>
          <button type="button" onClick={logout} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3.5 text-xs font-semibold text-[#f5ecd9]/80 transition hover:bg-white/10"><LogOut className="size-3.5" aria-hidden />{t("exLogout")}</button>
        </div>
        <div className="mt-4 flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("exYourName")} aria-label={t("exYourName")}
            className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3.5 text-[15px] text-[#f5ecd9] placeholder:text-[#f5ecd9]/35 focus:border-[#d4af6a]/50 focus:outline-none focus:ring-2 focus:ring-[#d4af6a]/20" />
          <button type="button" disabled={name.trim().length < 2 || name.trim() === me.name} onClick={saveName} className="h-11 rounded-xl border border-[#d4af6a]/40 bg-[#d4af6a]/10 px-4 text-sm font-semibold text-[#e6c682] transition hover:bg-[#d4af6a]/20 disabled:opacity-40">{t("exSaveName")}</button>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">{error}</p>}
      {rows === null ? <div aria-hidden className="space-y-3"><div className="ex-skel h-32 rounded-3xl" /><div className="ex-skel h-32 rounded-3xl" /></div> : (
        <>
          <section>
            <h2 className={`mb-3 text-xs font-semibold ${caps} text-[#d4af6a]`}>{t("exUpcoming")}</h2>
            {upcoming.length ? <ul className="space-y-3.5">{upcoming.map(card)}</ul> : (
              <div className="ex-glass rounded-3xl px-6 py-10 text-center">
                <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-[#d4af6a]/30 bg-[#d4af6a]/10"><Scissors className="size-6 text-[#d4af6a]" aria-hidden /></span>
                <p className="mt-4 text-sm text-[#f5ecd9]/65">{t("exNoUpcoming")}</p>
                <Link href="/explore" className="ex-gold-btn mt-5 inline-flex h-12 items-center rounded-xl px-6 text-[15px] font-bold">{t("exFindBarber")}</Link>
              </div>
            )}
          </section>
          <section>
            <h2 className={`mb-3 text-xs font-semibold ${caps} text-[#f5ecd9]/45`}>{t("exPast")}</h2>
            {past.length ? <ul className="space-y-3.5">{past.map(card)}</ul> : <p className="text-sm text-[#f5ecd9]/45">{t("exNoPast")}</p>}
          </section>
        </>
      )}
    </div>
  );
}
