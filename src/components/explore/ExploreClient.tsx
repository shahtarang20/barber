"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MapPin, Navigation, Search, Store, User as UserIcon, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useTranslation } from "@/lib/i18n";
import { directionsUrl, formatDistance } from "@/lib/geo";

interface Item {
  type: "BARBER" | "SHOP"; slug: string; name: string; href: string; area: string; address: string; logoUrl: string; intro: string;
  brandColor: string; lat: number; lng: number; distanceM: number | null; fromPrice: number | null;
}
type Pos = { lat: number; lng: number };
type Phase = "idle" | "locating" | "located" | "denied" | "failed";

const RADII = [2, 5, 10, 25, 50];
const PAGE = 20;

/** The customer app's home: shops near the customer, nearest first. Works without location too (A to Z). */
export function ExploreClient() {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("idle");
  const [pos, setPos] = useState<Pos | null>(null);
  const [q, setQ] = useState("");
  const [radius, setRadius] = useState(10);
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setPhase("failed"); return; }
    setPhase("locating");
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setPhase("located"); },
      (err) => setPhase(err.code === err.PERMISSION_DENIED ? "denied" : "failed"),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }, []);

  // If the customer already allowed location before, just use it; otherwise wait for them to press the button.
  useEffect(() => {
    let alive = true;
    navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((s) => { if (alive && s.state === "granted") locate(); }).catch(() => {});
    return () => { alive = false; };
  }, [locate]);

  // Load the first page again whenever what is asked for changes (the search box waits a moment while typing).
  useEffect(() => {
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const sp = new URLSearchParams({ page: "1", limit: String(PAGE) });
        if (pos) { sp.set("lat", String(pos.lat)); sp.set("lng", String(pos.lng)); sp.set("radiusKm", String(radius)); }
        if (q.trim()) sp.set("q", q.trim());
        const res = await fetch(`/api/public/explore/nearby?${sp}`);
        const json = await res.json().catch(() => null);
        if (id !== seq.current) return;
        if (!res.ok || !json?.success) throw new Error(json?.error?.message || t("exNetwork"));
        setItems(json.data); setPage(1); setHasMore(!!json.pagination?.hasMore);
      } catch (e) {
        if (id === seq.current) setError((e as Error).message || t("exNetwork"));
      } finally {
        if (id === seq.current) setLoading(false);
      }
    }, q ? 350 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` changes only with the language; the list is not reloaded for that
  }, [pos, radius, q]);

  const more = async () => {
    const id = seq.current;
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page + 1), limit: String(PAGE) });
      if (pos) { sp.set("lat", String(pos.lat)); sp.set("lng", String(pos.lng)); sp.set("radiusKm", String(radius)); }
      if (q.trim()) sp.set("q", q.trim());
      const res = await fetch(`/api/public/explore/nearby?${sp}`);
      const json = await res.json().catch(() => null);
      if (id !== seq.current) return;
      if (!res.ok || !json?.success) throw new Error(json?.error?.message || t("exNetwork"));
      setItems((prev) => [...prev, ...json.data]); setPage(page + 1); setHasMore(!!json.pagination?.hasMore);
    } catch (e) {
      setError((e as Error).message || t("exNetwork"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="flex items-center justify-between gap-2 py-4">
        <div className="flex items-center gap-2 text-lg font-bold tracking-tight"><Scissors className="size-5 text-green-600" aria-hidden />BarberBook</div>
        <div className="flex items-center gap-1">
          <LanguageSelector refresh />
          <Link href="/explore/account"><Button variant="ghost" size="sm"><UserIcon className="size-4" aria-hidden />{t("exAccount")}</Button></Link>
        </div>
      </header>

      <h1 className="text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">{t("exTitle")}</h1>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t("exSub")}</p>

      <section className="mt-4 space-y-3 rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        {phase === "located" ? (
          <p className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-400"><Navigation className="size-4" aria-hidden />{t("exNearYou")}</p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button onClick={locate} disabled={phase === "locating"}><MapPin className="size-4" aria-hidden />{phase === "locating" ? t("exLocating") : t("exUseLocation")}</Button>
            </div>
            {phase === "denied" && <p className="text-xs text-amber-700 dark:text-amber-400">{t("exLocDenied")}</p>}
            {phase === "failed" && <p className="text-xs text-amber-700 dark:text-amber-400">{t("exLocFailed")}</p>}
          </div>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("exSearchPh")} className="pl-9" aria-label={t("exSearchPh")} />
        </div>
        {pos && (
          <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label={t("exRadius")}>
            <span className="text-zinc-500">{t("exRadius")}</span>
            {RADII.map((r) => (
              <button key={r} type="button" onClick={() => setRadius(r)} aria-pressed={radius === r}
                className={`min-h-9 rounded-full border px-3 text-xs font-medium ${radius === r ? "border-green-600 bg-green-600 text-white" : "border-zinc-300 dark:border-zinc-700"}`}>
                {t("exKm").replace("{n}", String(r))}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <ul className="mt-4 space-y-3">
        {items.map((s) => (
          <li key={`${s.type}-${s.slug}`} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex gap-3">
              {s.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo of any size, shown small
                <img src={s.logoUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" loading="lazy" />
              ) : (
                <div className="flex size-14 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white" style={{ background: s.brandColor || "#16a34a" }} aria-hidden>
                  {(Array.from(s.name.trim())[0] || "B").toLocaleUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold">{s.name}</h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
                  {s.type === "SHOP" && <span className="inline-flex items-center gap-1"><Store className="size-3" aria-hidden />{t("exShop")}</span>}
                  {s.distanceM !== null && <span className="font-medium text-green-700 dark:text-green-400">{t("exAway").replace("{d}", formatDistance(s.distanceM))}</span>}
                  {s.fromPrice !== null && <span>{t("exFrom").replace("{n}", String(s.fromPrice))}</span>}
                </p>
                {(s.area || s.address) && <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{s.area || s.address}</p>}
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Link href={s.href} className="flex-1"><Button className="w-full">{t("exBook")}</Button></Link>
              <a href={directionsUrl({ lat: s.lat, lng: s.lng })} target="_blank" rel="noopener noreferrer"><Button variant="outline"><Navigation className="size-4" aria-hidden />{t("exDirections")}</Button></a>
            </div>
          </li>
        ))}
      </ul>

      {!loading && !error && items.length === 0 && (
        <p className="mt-8 text-center text-sm text-zinc-500">{pos || q ? t("exNone") : t("exNoneAll")}</p>
      )}
      {loading && <p className="mt-6 text-center text-sm text-zinc-500">{t("loading")}</p>}
      {hasMore && !loading && <div className="mt-4 flex justify-center"><Button variant="outline" onClick={more}>{t("exMore")}</Button></div>}
    </main>
  );
}
