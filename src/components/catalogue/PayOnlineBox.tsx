"use client";

import { Lock } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { CustomerLogin } from "@/components/explore/CustomerLogin";
import type { CustomerMe, PayMode } from "@/lib/usePayMode";

/** In the booking form: choose to pay at the shop or online now. Online needs a verified phone (login by SMS code). */
export function PayOnlineBox({ price, mode, onMode, me, checked, onLoggedIn }: { price: number; mode: PayMode; onMode: (m: PayMode) => void; me: CustomerMe | null; checked: boolean; onLoggedIn: () => void }) {
  const { t } = useTranslation();
  const rupees = `₹${new Intl.NumberFormat("en-IN").format(price)}`;
  const opt = "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left";
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-zinc-900">{t("payHow")}</legend>
      <label className={`${opt} ${mode === "shop" ? "border-zinc-900 bg-zinc-50" : "border-zinc-200"}`}>
        <input type="radio" name="payMode" className="mt-1 size-4" checked={mode === "shop"} onChange={() => onMode("shop")} />
        <span><span className="block text-sm font-medium">{t("payAtShop")}</span><span className="block text-xs text-zinc-500">{t("payAtShopNote")}</span></span>
      </label>
      <label className={`${opt} ${mode === "online" ? "border-green-600 bg-green-50" : "border-zinc-200"}`}>
        <input type="radio" name="payMode" className="mt-1 size-4" checked={mode === "online"} onChange={() => onMode("online")} />
        <span>
          <span className="block text-sm font-medium">{t("payOnlineNow").replace("{price}", rupees)}</span>
          <span className="flex items-center gap-1 text-xs text-zinc-500"><Lock className="size-3" aria-hidden />{t("payOnlineNote")}</span>
        </span>
      </label>
      {mode === "online" && checked && !me && (
        <div className="pt-1"><CustomerLogin embedded onDone={onLoggedIn} /></div>
      )}
      {mode === "online" && me && <p className="text-xs text-zinc-600">{t("payVerifiedAs").replace("{phone}", me.phone)}</p>}
    </fieldset>
  );
}
