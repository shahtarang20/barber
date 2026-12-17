"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, CircleUserRound, CircleX, CreditCard, LocateFixed, MapPin, Navigation, Navigation2, Search, SearchX, Store, Tag } from "lucide-react";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useTranslation } from "@/lib/i18n";
import { directionsUrl, formatDistance } from "@/lib/geo";
import { fromExplore } from "@/components/explore/BackToExplore";

interface Item {
  type: "BARBER" | "SHOP"; slug: string; name: string; href: string; area: string; address: string; logoUrl: string; intro: string;
  brandColor: string; lat: number; lng: number; distanceM: number | null; fromPrice: number | null; onlinePay: boolean;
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
  const [loading, setLoading] = useState(true); // true from the start, so "no shops" is never flashed before the first list arrives
  const [error, setError] = useState("");
  const seq = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setPhase("failed"); return; }
    setPhase("locating");
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setPhase("located"); },
      (err) => setPhase(err.code === err.PERMISSION_DENIED ? "denied" : "failed"),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }, []);

  // The search bar is plain until the list scrolls under it; only then does it become frosted glass with a hairline, as in iOS.
  useEffect(() => {
    const el = sentinel.current; if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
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

  const count = items.length;
  const initial = (n: string) => (Array.from(n.trim())[0] || "B").toLocaleUpperCase();
  const located = phase === "located";
  const radiusIndex = Math.max(0, RADII.indexOf(radius));

  return (
    <main className="mx-auto max-w-[640px]">
      {/* top bar: language and account, the large title below it, like a native large-title screen */}
      <header className="flex items-center justify-end gap-2 px-4 pt-2">
        <LanguageSelector refresh ios />
        <Link href="/explore/account" aria-label={t("exAccount")} className="ix-fill ix-press ix-blue flex size-11 items-center justify-center rounded-full"><CircleUserRound className="size-[24px]" aria-hidden /></Link>
      </header>

      <div className="px-4 pb-3 pt-1">
        <h1 className="ix-title">{t("exTitle")}</h1>
        <p className="ix-l2 mt-1 text-[15px] leading-[1.35]">{t("exSub")}</p>
      </div>

      {/* location: one tappable row */}
      <div className="px-4">
        <div className="ix-card overflow-hidden">
          <button type="button" onClick={locate} disabled={phase === "locating"} className="ix-press flex min-h-[56px] w-full items-center gap-3 px-4 text-left disabled:opacity-70">
            <span className="ix-blue flex size-8 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--ix-blue)_14%,transparent)]"><LocateFixed className={`size-[18px] ${phase === "locating" ? "animate-pulse" : ""}`} aria-hidden /></span>
            <span className="flex-1 text-[17px]">{phase === "locating" ? t("exLocating") : located ? t("exNearYou") : t("exUseLocation")}</span>
            {located ? <span className="ix-blue text-[15px]">{t("exUpdate")}</span> : <ChevronRight className="ix-l3 size-5" aria-hidden />}
          </button>
        </div>
        {phase === "denied" && <p className="ix-orange mt-2 px-1 text-[13px] leading-snug">{t("exLocDenied")}</p>}
        {phase === "failed" && <p className="ix-orange mt-2 px-1 text-[13px] leading-snug">{t("exLocFailed")}</p>}
      </div>

      {/* search and distance stay at the top while the list scrolls */}
      <div ref={sentinel} aria-hidden className="h-3" />
      <div className={`sticky top-0 z-30 space-y-2.5 px-4 pb-2.5 pt-1.5 transition-colors ${stuck ? "ix-blur border-b-[0.5px] ix-sep" : "border-b-[0.5px] border-transparent"}`} style={{ top: "env(safe-area-inset-top)" }}>
        <div className="relative">
          <Search className="ix-l2 pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("exSearchPh")} aria-label={t("exSearchPh")} enterKeyHint="search" autoCapitalize="none" className="ix-field pr-10" />
          {q && <button type="button" onClick={() => setQ("")} aria-label={t("exClear")} className="ix-l2 ix-press absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center"><CircleX className="size-[18px]" aria-hidden /></button>}
        </div>
        {pos && (
          <div className="ix-seg" role="group" aria-label={t("exRadius")}>
            <span aria-hidden className="ix-seg-thumb" style={{ width: `calc((100% - 4px) / ${RADII.length})`, transform: `translateX(${radiusIndex * 100}%)` }} />
            {RADII.map((r) => (
              <button key={r} type="button" onClick={() => setRadius(r)} aria-pressed={radius === r} className={radius === r ? "" : "ix-l2"}>{t("exKm").replace("{n}", String(r))}</button>
            ))}
          </div>
        )}
      </div>

      <div className="px-4">
        {error && <p role="alert" className="ix-card ix-red mt-3 flex items-start gap-2 px-4 py-3 text-[15px]"><CircleX className="mt-0.5 size-[18px] shrink-0" aria-hidden />{error}</p>}

        {!loading && count > 0 && <p className="ix-l2 mb-2 mt-3 px-1 text-[13px]">{count === 1 ? t("exPlacesOne") : t("exPlaces").replace("{n}", String(count) + (hasMore ? "+" : ""))}</p>}

        <ul className="mt-3 space-y-3">
          {loading && items.length === 0 && [0, 1, 2].map((i) => (
            <li key={i} aria-hidden className="ix-card p-4">
              <div className="flex gap-3"><div className="ix-skel size-14 shrink-0 rounded-[14px]" /><div className="flex-1 space-y-2.5 pt-1"><div className="ix-skel h-4 w-2/3 rounded-md" /><div className="ix-skel h-3 w-1/2 rounded-md" /><div className="ix-skel h-3 w-1/3 rounded-md" /></div></div>
              <div className="ix-skel mt-4 h-11 rounded-xl" />
            </li>
          ))}
          {items.map((s, i) => (
            <li key={`${s.type}-${s.slug}`} className="ix-rise ix-card overflow-hidden" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
              <Link href={fromExplore(s.href)} className="ix-press flex items-center gap-3 px-4 pb-3 pt-4">
                {s.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo of any size, shown small
                  <img src={s.logoUrl} alt="" className="size-14 shrink-0 rounded-[14px] object-cover" loading="lazy" />
                ) : (
                  <div className="ix-fill ix-l2 flex size-14 shrink-0 items-center justify-center rounded-[14px] text-[22px] font-semibold" aria-hidden>{initial(s.name)}</div>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[17px] font-semibold leading-snug">{s.name}</h2>
                  <p className="ix-l2 mt-0.5 flex items-center gap-1.5 text-[14px]">
                    <MapPin className="size-[14px] shrink-0" aria-hidden /><span className="truncate">{s.area || s.address || "—"}</span>
                    {s.distanceM !== null && <>
                      <span aria-hidden>·</span>
                      <span className="inline-flex shrink-0 items-center gap-1" aria-label={t("exAway").replace("{d}", formatDistance(s.distanceM))}><Navigation2 className="size-[13px]" aria-hidden />{formatDistance(s.distanceM)}</span>
                    </>}
                  </p>
                  <p className="mt-2 flex flex-wrap gap-1.5 text-[12px] font-medium">
                    {s.type === "SHOP" && <span className="ix-fill ix-l2 inline-flex items-center gap-1 rounded-md px-2 py-[3px]"><Store className="size-3" aria-hidden />{t("exShop")}</span>}
                    {s.onlinePay && <span className="ix-fill ix-l2 inline-flex items-center gap-1 rounded-md px-2 py-[3px]"><CreditCard className="size-3" aria-hidden />{t("exPayOnlineTag")}</span>}
                    {s.fromPrice !== null && <span className="ix-fill ix-l2 inline-flex items-center gap-1 rounded-md px-2 py-[3px]"><Tag className="size-3" aria-hidden />{t("exFrom").replace("{n}", String(Math.round(s.fromPrice)))}</span>}
                  </p>
                </div>
                <ChevronRight className="ix-l3 size-5 shrink-0" aria-hidden />
              </Link>
              <div className="ix-hair mx-4" />
              <div className="flex gap-2.5 px-4 pb-4 pt-3">
                <Link href={fromExplore(s.href)} className="ix-pill ix-press flex-1">{t("exBook")}</Link>
                <a href={directionsUrl({ lat: s.lat, lng: s.lng })} target="_blank" rel="noopener noreferrer" className="ix-pill ix-pill-gray ix-press"><Navigation className="size-4" aria-hidden />{t("exDirections")}</a>
              </div>
            </li>
          ))}
        </ul>

        {!loading && !error && items.length === 0 && (
          <div className="px-6 py-16 text-center">
            <span className="ix-fill ix-l2 mx-auto flex size-16 items-center justify-center rounded-full"><SearchX className="size-8" aria-hidden /></span>
            <p className="mt-4 text-[20px] font-semibold">{t("exNoResultsTitle")}</p>
            <p className="ix-l2 mx-auto mt-1 max-w-xs text-[15px] leading-snug">{pos || q ? t("exNone") : t("exNoneAll")}</p>
          </div>
        )}
        {loading && items.length > 0 && <p className="ix-l2 mt-5 text-center text-[13px]">{t("loading")}</p>}
        {hasMore && !loading && <div className="mt-4 flex justify-center"><button type="button" onClick={more} className="ix-pill ix-pill-gray ix-press">{t("exMore")}</button></div>}
      </div>
    </main>
  );
}
