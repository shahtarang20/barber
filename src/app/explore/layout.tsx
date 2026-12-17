import type { Metadata, Viewport } from "next";
import { ExploreTabs } from "@/components/explore/ExploreTabs";

// The customer app: its own name, colour and installable manifest. Everything else (language, update card) comes from the root layout.
export const metadata: Metadata = {
  title: "Barbers near you",
  description: "Find barbers and salons near you and book a time in a few taps.",
  manifest: "/customer-manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "BarberBook" },
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f2f2f7" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }],
  width: "device-width", initialScale: 1, viewportFit: "cover",
};

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ix min-h-screen" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="pb-[calc(84px+env(safe-area-inset-bottom))]">{children}</div>
      <ExploreTabs />
    </div>
  );
}
