"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, CalendarCheck } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

/** The bottom tab bar, like an iOS app's: translucent, hairline on top, the current tab in the accent colour. */
export function ExploreTabs() {
  const { t } = useTranslation();
  const path = usePathname();
  const tabs = [
    { href: "/explore", label: t("exTabExplore"), Icon: Compass, on: path === "/explore" },
    { href: "/explore/account", label: t("exAccount"), Icon: CalendarCheck, on: path.startsWith("/explore/account") },
  ];
  return (
    <nav aria-label="Customer app" className="ix-blur fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] ix-sep" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="mx-auto flex max-w-[640px]">
        {tabs.map(({ href, label, Icon, on }) => (
          <li key={href} className="flex-1">
            <Link href={href} aria-current={on ? "page" : undefined} className={`ix-press flex h-[52px] flex-col items-center justify-center gap-[3px] text-[10px] font-medium ${on ? "ix-blue" : "ix-l2"}`}>
              <Icon className="size-[25px]" aria-hidden strokeWidth={on ? 2.2 : 1.7} />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
