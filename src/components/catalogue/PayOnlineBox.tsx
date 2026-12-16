"use client";

import { Lock } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { CustomerLogin } from "@/components/explore/CustomerLogin";
import type { CustomerMe, PayMode } from "@/lib/usePayMode";

/** A radio dot drawn by hand: the browser's own one turns into a white disc on dark themes, so the chosen option was hard to tell. */
function Dot({ on, accent }: { on: boolean; accent: string }) {
  return (
    <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2" style={{ borderColor: on ? accent : "color-mix(in srgb, currentColor 40%, transparent)" }}>
      <span className="size-2.5 rounded-full transition-transform" style={{ background: accent, transform: on ? "scale(1)" : "scale(0)" }} />
    </span>
  );
}

/** In the booking form: choose to pay at the shop or online now. Online needs a verified phone (login by SMS code). */
export function PayOnlineBox({ price, mode, onMode, me, checked, onLoggedIn }: { price: number; mode: PayMode; onMode: (m: PayMode) => void; me: CustomerMe | null; checked: boolean; onLoggedIn: () => void }) {
  const { t } = useTranslation();
  const rupees = `₹${new Intl.NumberFormat("en-IN").format(price)}`;
  // Colours come from the page's own theme (text colour is inherited), so this reads on dark and light booking pages alike.
  const opt = "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-colors";
  const accent = "var(--t-accent, #16a34a)";
  const idle = { borderColor: "color-mix(in srgb, currentColor 20%, transparent)" };
  const on = { borderColor: accent, background: `color-mix(in srgb, ${accent} 14%, transparent)` };
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{t("payHow")}</legend>
      <label className={opt} style={mode === "shop" ? on : idle}>
        <input type="radio" name="payMode" className="peer sr-only" checked={mode === "shop"} onChange={() => onMode("shop")} />
        <Dot on={mode === "shop"} accent={accent} />
        <span><span className="block text-sm font-medium">{t("payAtShop")}</span><span className="block text-xs opacity-65">{t("payAtShopNote")}</span></span>
      </label>
      <label className={opt} style={mode === "online" ? on : idle}>
        <input type="radio" name="payMode" className="peer sr-only" checked={mode === "online"} onChange={() => onMode("online")} />
        <Dot on={mode === "online"} accent={accent} />
        <span>
          <span className="block text-sm font-medium">{t("payOnlineNow").replace("{price}", rupees)}</span>
          <span className="flex items-center gap-1 text-xs opacity-65"><Lock className="size-3" aria-hidden />{t("payOnlineNote")}</span>
        </span>
      </label>
      {mode === "online" && checked && !me && (
        <div className="pt-1"><CustomerLogin embedded onDone={onLoggedIn} /></div>
      )}
      {mode === "online" && me && <p className="text-xs opacity-70">{t("payVerifiedAs").replace("{phone}", me.phone)}</p>}
    </fieldset>
  );
}
