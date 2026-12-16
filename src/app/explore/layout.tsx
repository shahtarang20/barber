import type { Metadata, Viewport } from "next";
import { Playfair_Display } from "next/font/google";
import { ExploreTabs } from "@/components/explore/ExploreTabs";

const serif = Playfair_Display({ subsets: ["latin"], display: "swap", variable: "--ex-serif", weight: ["500", "700"] });

// The customer app: its own name, colour and installable manifest. Everything else (language, update card) comes from the root layout.
export const metadata: Metadata = {
  title: "Barbers near you",
  description: "Find barbers and salons near you and book a time in a few taps.",
  manifest: "/customer-manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "BarberBook" },
};
export const viewport: Viewport = { themeColor: "#0c0a0b", width: "device-width", initialScale: 1 };

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${serif.variable} relative min-h-screen overflow-x-clip bg-[#0c0a0b] text-[#f5ecd9]`}>
      {/* soft burgundy and gold glows behind everything */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(120,30,50,.38),transparent_70%)]" />
      <div aria-hidden className="pointer-events-none absolute -right-24 top-40 size-72 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,106,.12),transparent)]" />
      <div className="relative pb-24">{children}</div>
      <ExploreTabs />
    </div>
  );
}
