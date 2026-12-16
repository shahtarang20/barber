"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
export function CustomerLogin({ onDone, embedded = false }: { onDone: () => void; embedded?: boolean }) {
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

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-lg font-semibold">{t("exLoginTitle")}</h2>
      {!sent ? (
        <Box embedded={embedded} onSubmit={send} className="mt-3 space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("exLoginSub")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="cx-phone">{t("exMobile")}</Label>
            <Input id="cx-phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={enter(() => send())} placeholder="98765 43210" required />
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

