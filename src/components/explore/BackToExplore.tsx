"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ticket } from "lucide-react";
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
        <Link href="/explore/account" className="inline-flex items-center justify-center gap-2 font-semibold underline underline-offset-4"><Ticket className="size-4" aria-hidden />{t("exAccount")}</Link>
        <Link href="/explore" className="inline-flex items-center justify-center gap-2 opacity-80 underline underline-offset-4"><ArrowLeft className="size-4" aria-hidden />{t("exBackToShops")}</Link>
      </div>
    );
  }
  return (
    <Link href="/explore" aria-label={t("exBackToShops")} className="fixed left-3 top-3 z-40 inline-flex h-10 items-center gap-1.5 rounded-full bg-black/60 pl-2.5 pr-3.5 text-sm font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/75">
      <ArrowLeft className="size-4" aria-hidden />{t("exBackToShops")}
    </Link>
  );
}
