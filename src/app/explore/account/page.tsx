import type { Metadata } from "next";
import { AccountClient } from "@/components/explore/AccountClient";

export const metadata: Metadata = { title: "My bookings", robots: { index: false, follow: false } };

export default function AccountPage() {
  return <AccountClient />;
}
