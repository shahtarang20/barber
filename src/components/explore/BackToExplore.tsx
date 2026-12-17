"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

/** The marker the customer app adds to a shop's link, so the booking page knows the customer came from the app. */
export const FROM_EXPLORE = "from=explore";
export const fromExplore = (href: string) => (href ? `${href}${href.includes("?") ? "&" : "?"}${FROM_EXPLORE}` : href);

function useCameFromExplore(): boolean {
  const [yes, setYes] = useState(false);
  useEffect(() => { setYes(new URLSearchParams(window.location.search).get("from") === "explore"); }, []);
  return yes;
}

/**
 * Only for customers who opened this page from the customer app (a shop owner's own booking link never shows it).
 * `floating`: a small pill over the top-left corner of the page. `inline`: links under the booking confirmation.
 */
export function BackToExplore({ variant = "floating" }: { variant?: "floating" | "inline" }) {
  const { t } = useTranslation();
  const from = useCameFromExplore();
  if (!from) return null;
  if (variant === "inline") {
    return (
      <div className="mt-3 flex flex-col gap-2 text-center text-sm">
        <Link href="/explore/account" className="inline-flex items-center justify-center gap-2 font-semibold underline underline-offset-4"><CalendarCheck className="size-4" aria-hidden />{t("exAccount")}</Link>
        <Link href="/explore" className="inline-flex items-center justify-center gap-2 opacity-80 underline underline-offset-4"><ChevronLeft className="size-4" aria-hidden />{t("exBackToShops")}</Link>
      </div>
    );
  }
  return (
    <Link href="/explore" aria-label={t("exBackToShops")} className="fixed left-3 z-40 inline-flex h-10 items-center gap-0.5 rounded-full bg-white/85 pl-2 pr-3.5 text-[15px] font-medium text-[#007aff] shadow-[0_2px_12px_rgba(0,0,0,.18)] backdrop-blur-xl transition active:scale-95" style={{ top: "calc(env(safe-area-inset-top) + 10px)" }}>
      <ChevronLeft className="size-[22px]" aria-hidden />{t("exBackToShops")}
    </Link>
  );
}
