"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CircleAlert, MessageSquareText, Smartphone } from "lucide-react";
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
export function CustomerLogin({ onDone, embedded = false, ios = false }: { onDone: () => void; embedded?: boolean; ios?: boolean }) {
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

  if (ios) {
    const err = error && <p role="alert" className="ix-red flex items-start gap-1.5 px-1 text-[14px] leading-snug"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{error}</p>;
    return (
      <section className="ix-rise pt-4">
        <div className="mb-6 text-center">
          <span className="ix-fill ix-blue mx-auto flex size-[72px] items-center justify-center rounded-[22px]">{sent ? <MessageSquareText className="size-9" aria-hidden /> : <Smartphone className="size-9" aria-hidden />}</span>
          <h2 className="mt-4 text-[24px] font-bold tracking-tight">{t("exLoginTitle")}</h2>
          <p className="ix-l2 mx-auto mt-1 max-w-[19rem] text-[15px] leading-snug">{sent ? t("exCodeSent").replace("{phone}", phone) : t("exLoginSub")}</p>
        </div>
        {!sent ? (
          <Box embedded={embedded} onSubmit={send} className="space-y-3">
            <label htmlFor="cx-phone" className="sr-only">{t("exMobile")}</label>
            <div className="ix-card flex min-h-[56px] items-center gap-3 px-4">
              <span className="text-[17px] font-medium">+91</span><span aria-hidden className="ix-hair !h-6 !w-[0.5px]" />
              <input id="cx-phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={enter(() => send())} placeholder="98765 43210" required className="h-[56px] min-w-0 flex-1 bg-transparent text-[19px] outline-none placeholder:text-[var(--ix-l3)]" />
            </div>
            {err}
            <button type={embedded ? "button" : "submit"} onClick={embedded ? () => send() : undefined} className="ix-btn ix-press" disabled={busy || phone.replace(/\D/g, "").length < 10}>{busy ? t("exSending") : t("exSendCode")}</button>
          </Box>
        ) : (
          <Box embedded={embedded} onSubmit={verify} className="space-y-3">
            <label htmlFor="cx-code" className="sr-only">{t("exCode")}</label>
            <div className="ix-card px-4">
              <input id="cx-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={enter(() => verify())} placeholder="••••••" className="h-[64px] w-full bg-transparent text-center text-[32px] font-semibold tracking-[0.5em] outline-none placeholder:text-[var(--ix-l3)]" required autoFocus />
            </div>
            <div className="ix-card flex min-h-[52px] items-center px-4">
              <input id="cx-name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter(() => verify())} placeholder={t("exNameOptional")} aria-label={t("exNameOptional")} className="h-[52px] w-full bg-transparent text-[17px] outline-none placeholder:text-[var(--ix-l3)]" />
            </div>
            {err}
            <button type={embedded ? "button" : "submit"} onClick={embedded ? () => verify() : undefined} className="ix-btn ix-press" disabled={busy || code.length !== 6}>{busy ? t("exVerifying") : t("exVerify")}</button>
            <div className="flex items-center justify-between px-1 text-[15px]">
              <button type="button" className="ix-blue ix-press disabled:opacity-40" disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? t("exResendIn").replace("{s}", String(wait)) : t("exResend")}</button>
              <button type="button" className="ix-blue ix-press" onClick={() => { setSent(false); setError(""); }}>{t("exChangeNumber")}</button>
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

