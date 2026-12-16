import type { Metadata, Viewport } from "next";

// The customer app: its own name, colour and installable manifest. Everything else (fonts, language, update card) comes from the root layout.
export const metadata: Metadata = {
  title: "Barbers near you",
  description: "Find barbers and salons near you and book a time in a few taps.",
  manifest: "/customer-manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "BarberBook" },
};
export const viewport: Viewport = { themeColor: "#16a34a", width: "device-width", initialScale: 1 };

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">{children}</div>;
}
