"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyRound, Smartphone } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

export async function customerCall<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const err = new Error(json?.error?.message || "Something went wrong. Please try again.") as Error & { status?: number; retryAfter?: number };
    err.status = res.status; err.retryAfter = json?.error?.retryAfter;
    throw err;
  }
  return json.data as T;
}

/** A real <form> on its own page; a plain box inside another form (declared out here so its inputs keep focus between renders). */
function Box({ embedded, children, className, onSubmit }: { embedded: boolean; children: React.ReactNode; className?: string; onSubmit: (e: React.FormEvent) => void }) {
  return embedded ? <div className={className}>{children}</div> : <form onSubmit={onSubmit} className={className}>{children}</form>;
}

/**
 * `embedded`: used INSIDE another form (the booking form). A <form> may not contain a <form>, so there it is plain boxes with buttons
 * and the Enter key, and nothing here can submit the outer form by accident.
 */
export function CustomerLogin({ onDone, embedded = false, dark = false }: { onDone: () => void; embedded?: boolean; dark?: boolean }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");

  const enter = (fn: () => void) => (e: React.KeyboardEvent) => { if (embedded && e.key === "Enter") { e.preventDefault(); fn(); } };

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await customerCall<{ resendIn: number }>("/api/customer/otp/send", { method: "POST", body: JSON.stringify({ phone }) });
      setSent(true); setWait(r.resendIn); setCode("");
    } catch (err) {
      const ex = err as Error & { retryAfter?: number };
      setError(ex.message);
      if (ex.retryAfter) { setSent(true); setWait(ex.retryAfter); }
    } finally { setBusy(false); }
  };

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError("");
    try {
      await customerCall("/api/customer/otp/verify", { method: "POST", body: JSON.stringify({ phone, code, name: name.trim() || undefined }) });
      onDone();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  if (dark) {
    const field = "h-14 w-full rounded-xl border border-white/10 bg-black/35 px-4 text-lg text-[#f5ecd9] placeholder:text-[#f5ecd9]/30 focus:border-[#d4af6a]/55 focus:outline-none focus:ring-2 focus:ring-[#d4af6a]/25";
    const goldBtn = "ex-gold-btn flex h-13 min-h-[52px] w-full items-center justify-center rounded-xl text-[15px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45";
    return (
      <section className="ex-glass ex-rise rounded-3xl p-6 shadow-[0_30px_60px_-30px_rgba(0,0,0,.9)]">
        <span className="flex size-12 items-center justify-center rounded-full border border-[#d4af6a]/35 bg-[#d4af6a]/10 text-[#d4af6a]">{sent ? <KeyRound className="size-5" aria-hidden /> : <Smartphone className="size-5" aria-hidden />}</span>
        <h2 className="ex-serif mt-4 text-2xl font-bold">{t("exLoginTitle")}</h2>
        {!sent ? (
          <Box embedded={embedded} onSubmit={send} className="mt-2 space-y-4">
            <p className="text-sm leading-relaxed text-[#f5ecd9]/60">{t("exLoginSub")}</p>
            <div className="space-y-2">
              <label htmlFor="cx-phone" className="text-xs font-semibold text-[#f5ecd9]/60">{t("exMobile")}</label>
              <div className="flex gap-2">
                <span className="flex h-14 items-center rounded-xl border border-white/10 bg-black/35 px-3.5 text-lg text-[#f5ecd9]/70">+91</span>
                <input id="cx-phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={enter(() => send())} placeholder="98765 43210" required className={field} />
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
            <button type={embedded ? "button" : "submit"} onClick={embedded ? () => send() : undefined} className={goldBtn} disabled={busy || phone.replace(/\D/g, "").length < 10}>{busy ? t("exSending") : t("exSendCode")}</button>
          </Box>
        ) : (
          <Box embedded={embedded} onSubmit={verify} className="mt-2 space-y-4">
            <p className="text-sm leading-relaxed text-[#f5ecd9]/60">{t("exCodeSent").replace("{phone}", phone)}</p>
            <div className="space-y-2">
              <label htmlFor="cx-code" className="text-xs font-semibold text-[#f5ecd9]/60">{t("exCode")}</label>
              <input id="cx-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={enter(() => verify())} className={`${field} h-16 text-center text-3xl font-semibold tracking-[0.55em]`} required autoFocus />
            </div>
            <div className="space-y-2">
              <label htmlFor="cx-name" className="text-xs font-semibold text-[#f5ecd9]/60">{t("exNameOptional")}</label>
              <input id="cx-name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter(() => verify())} className={field} />
            </div>
            {error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
            <button type={embedded ? "button" : "submit"} onClick={embedded ? () => verify() : undefined} className={goldBtn} disabled={busy || code.length !== 6}>{busy ? t("exVerifying") : t("exVerify")}</button>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <button type="button" className="text-[#e6c682] underline-offset-4 hover:underline disabled:text-[#f5ecd9]/35 disabled:no-underline" disabled={wait > 0 || busy} onClick={() => send()}>
                {wait > 0 ? t("exResendIn").replace("{s}", String(wait)) : t("exResend")}
              </button>
              <button type="button" className="text-[#f5ecd9]/60 underline-offset-4 hover:underline" onClick={() => { setSent(false); setError(""); }}>{t("exChangeNumber")}</button>
            </div>
          </Box>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-lg font-semibold">{t("exLoginTitle")}</h2>
      {!sent ? (
        <Box embedded={embedded} onSubmit={send} className="mt-3 space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("exLoginSub")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="cx-phone">{t("exMobile")}</Label>
            <Input id="cx-phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={enter(() => send())} placeholder="98765 43210" required />
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type={embedded ? "button" : "submit"} onClick={embedded ? () => send() : undefined} className="w-full" disabled={busy || phone.replace(/\D/g, "").length < 10}>{busy ? t("exSending") : t("exSendCode")}</Button>
        </Box>
      ) : (
        <Box embedded={embedded} onSubmit={verify} className="mt-3 space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("exCodeSent").replace("{phone}", phone)}</p>
          <div className="space-y-1.5">
            <Label htmlFor="cx-code">{t("exCode")}</Label>
            <Input id="cx-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={enter(() => verify())} className="text-center text-2xl tracking-[0.5em]" required autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cx-name">{t("exNameOptional")}</Label>
            <Input id="cx-name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter(() => verify())} />
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type={embedded ? "button" : "submit"} onClick={embedded ? () => verify() : undefined} className="w-full" disabled={busy || code.length !== 6}>{busy ? t("exVerifying") : t("exVerify")}</Button>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <button type="button" className="text-green-700 underline disabled:text-zinc-400 disabled:no-underline" disabled={wait > 0 || busy} onClick={() => send()}>
              {wait > 0 ? t("exResendIn").replace("{s}", String(wait)) : t("exResend")}
            </button>
            <button type="button" className="text-zinc-600 underline" onClick={() => { setSent(false); setError(""); }}>{t("exChangeNumber")}</button>
          </div>
        </Box>
      )}
    </section>
  );
}

