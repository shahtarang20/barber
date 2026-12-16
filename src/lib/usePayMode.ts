"use client";

import { useCallback, useEffect, useState } from "react";

export type PayMode = "shop" | "online";
export interface CustomerMe { phone: string; name: string }

/** "Pay at the shop" or "Pay online" for the booking form, and who (if anyone) is logged in to pay. Loads the login only once online is chosen. */
export function usePayMode(available: boolean) {
  const [mode, setMode] = useState<PayMode>("shop");
  const [me, setMe] = useState<CustomerMe | null>(null);
  const [checked, setChecked] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/customer/me", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      setMe(res.ok && json?.success ? json.data : null);
    } catch { setMe(null); } finally { setChecked(true); }
  }, []);

  useEffect(() => { if (available && mode === "online" && !checked) void refresh(); }, [available, mode, checked, refresh]);

  return { mode: available ? mode : "shop" as PayMode, setMode, me, checked, refresh, online: available && mode === "online" };
}
