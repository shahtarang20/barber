"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Ticket } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

/** App-style bottom bar of the customer app: Explore and My bookings. */
export function ExploreTabs() {
  const { t } = useTranslation();
  const path = usePathname();
  const tabs = [
    { href: "/explore", label: t("exTabExplore"), Icon: Compass, on: path === "/explore" },
    { href: "/explore/account", label: t("exAccount"), Icon: Ticket, on: path.startsWith("/explore/account") },
  ];
  return (
    <nav aria-label="Customer app" className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0c0a0b]/85 backdrop-blur-xl" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="mx-auto flex max-w-2xl">
        {tabs.map(({ href, label, Icon, on }) => (
          <li key={href} className="flex-1">
            <Link href={href} aria-current={on ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium tracking-wide transition-colors ${on ? "text-[#e6c682]" : "text-[#f5ecd9]/55 hover:text-[#f5ecd9]"}`}>
              <Icon className="size-5" aria-hidden strokeWidth={on ? 2.2 : 1.8} />
              {label}
              <span className={`mt-0.5 h-0.5 w-5 rounded-full ${on ? "bg-[#d4af6a]" : "bg-transparent"}`} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
