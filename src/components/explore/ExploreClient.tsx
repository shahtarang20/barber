"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Crosshair, MapPin, Navigation, Search, Scissors, Store, User as UserIcon, X } from "lucide-react";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useTranslation } from "@/lib/i18n";
import { directionsUrl, formatDistance } from "@/lib/geo";
import { fromExplore } from "@/components/explore/BackToExplore";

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
  const { t, language } = useTranslation();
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

  const count = items.length;
  const caps = language === "en" ? "uppercase tracking-[0.2em]" : ""; // wide-spaced capitals only suit English letters
  const initial = (n: string) => (Array.from(n.trim())[0] || "B").toLocaleUpperCase();

  return (
    <main className="mx-auto max-w-2xl px-4">
      <header className="flex items-center justify-between gap-2 pb-2 pt-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-full ex-gold-btn"><Scissors className="size-4" aria-hidden /></span>
          <span className="ex-serif text-xl font-bold tracking-tight">BarberBook</span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelector refresh dark />
          <Link href="/explore/account" aria-label={t("exAccount")} className="flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#f5ecd9] transition hover:bg-white/10"><UserIcon className="size-4" aria-hidden /></Link>
        </div>
      </header>

      <section className="pb-5 pt-6">
        <p className={`mb-2 flex items-center gap-2 text-[11px] font-semibold ${caps} text-[#d4af6a]`}>
          <span className="h-px w-6 bg-[#d4af6a]/60" aria-hidden />
          {phase === "located" ? t("exNearYou") : "BarberBook"}
        </p>
        <h1 className="ex-serif text-balance text-[2.1rem] font-bold leading-[1.1] sm:text-5xl">
          <span className="ex-gold-text">{t("exTitle")}</span>
        </h1>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#f5ecd9]/65">{t("exSub")}</p>
      </section>

      <section className="ex-glass sticky top-2 z-30 rounded-2xl p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,.8)]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#f5ecd9]/45" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("exSearchPh")} aria-label={t("exSearchPh")}
              className="h-12 w-full rounded-xl border border-transparent bg-black/30 pl-10 pr-9 text-[15px] text-[#f5ecd9] placeholder:text-[#f5ecd9]/40 focus:border-[#d4af6a]/50 focus:outline-none focus:ring-2 focus:ring-[#d4af6a]/25" />
            {q && <button type="button" onClick={() => setQ("")} aria-label="Clear" className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[#f5ecd9]/55 hover:bg-white/10"><X className="size-4" aria-hidden /></button>}
          </div>
          <button type="button" onClick={locate} disabled={phase === "locating"} aria-label={phase === "located" ? t("exNearYou") : t("exUseLocation")}
            className={`flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold ${phase === "located" ? "w-12" : "px-3.5"} transition disabled:cursor-wait ${phase === "located" ? "border border-[#d4af6a]/40 bg-[#d4af6a]/10 text-[#e6c682]" : "ex-gold-btn"} ${phase === "idle" ? "ex-pulse" : ""}`}>
            <Crosshair className={`size-4 ${phase === "locating" ? "animate-spin" : ""}`} aria-hidden />
            {phase !== "located" && <span className="hidden min-[380px]:inline">{phase === "locating" ? t("exLocating") : t("exUseLocation")}</span>}
          </button>
        </div>
        {pos && (
          <div className="ex-noscroll mt-2 flex items-center gap-1.5 overflow-x-auto px-0.5 pb-0.5" role="group" aria-label={t("exRadius")}>
            <span className="shrink-0 pl-1 pr-1 text-xs text-[#f5ecd9]/50">{t("exRadius")}</span>
            {RADII.map((r) => (
              <button key={r} type="button" onClick={() => setRadius(r)} aria-pressed={radius === r}
                className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition ${radius === r ? "border-[#d4af6a] bg-[#d4af6a] text-[#1a1208]" : "border-white/12 bg-white/[0.03] text-[#f5ecd9]/75 hover:bg-white/10"}`}>
                {t("exKm").replace("{n}", String(r))}
              </button>
            ))}
          </div>
        )}
      </section>
      {phase === "denied" && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">{t("exLocDenied")}</p>}
      {phase === "failed" && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">{t("exLocFailed")}</p>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">{error}</p>}

      {!loading && count > 0 && (
        <p className={`mb-3 mt-6 text-xs font-medium ${caps} text-[#f5ecd9]/45`}>{count === 1 ? t("exPlacesOne") : t("exPlaces").replace("{n}", String(count) + (hasMore ? "+" : ""))}</p>
      )}

      <ul className="mt-4 space-y-4">
        {loading && items.length === 0 && [0, 1, 2].map((i) => (
          <li key={i} aria-hidden className="ex-glass rounded-3xl p-4">
            <div className="flex gap-3.5"><div className="ex-skel size-16 shrink-0 rounded-2xl" /><div className="flex-1 space-y-2.5 pt-1"><div className="ex-skel h-4 w-2/3 rounded" /><div className="ex-skel h-3 w-1/3 rounded" /><div className="ex-skel h-3 w-1/2 rounded" /></div></div>
            <div className="ex-skel mt-4 h-12 rounded-xl" />
          </li>
        ))}
        {items.map((s, i) => (
          <li key={`${s.type}-${s.slug}`} className="ex-rise group ex-glass relative overflow-hidden rounded-3xl p-4 transition duration-300 hover:-translate-y-0.5 hover:border-[#d4af6a]/30" style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full opacity-25 blur-2xl transition-opacity group-hover:opacity-45" style={{ background: s.brandColor || "#16a34a" }} />
            <div className="relative flex gap-3.5">
              {s.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo of any size, shown small
                <img src={s.logoUrl} alt="" className="size-16 shrink-0 rounded-2xl object-cover ring-1 ring-white/15" loading="lazy" />
              ) : (
                <div className="ex-serif flex size-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold text-white shadow-lg ring-1 ring-white/20" style={{ background: `linear-gradient(145deg, ${s.brandColor || "#16a34a"}, ${s.brandColor || "#16a34a"}99)` }} aria-hidden>
                  {initial(s.name)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="ex-serif truncate text-lg font-bold leading-tight">{s.name}</h2>
                  {s.distanceM !== null && <span aria-label={t("exAway").replace("{d}", formatDistance(s.distanceM))} className="shrink-0 rounded-full border border-[#d4af6a]/35 bg-[#d4af6a]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#e6c682]">{formatDistance(s.distanceM)}</span>}
                </div>
                {(s.area || s.address) && <p className="mt-1 flex items-start gap-1.5 text-sm text-[#f5ecd9]/60"><MapPin className="mt-0.5 size-3.5 shrink-0 text-[#d4af6a]/80" aria-hidden /><span className="line-clamp-1">{s.area || s.address}</span></p>}
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#f5ecd9]/55">
                  {s.type === "SHOP" && <span className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[#f5ecd9]/80"><Store className="size-3" aria-hidden />{t("exShop")}</span>}
                  {s.fromPrice !== null && <span className="font-medium text-[#f5ecd9]/85">{t("exFrom").replace("{n}", String(Math.round(s.fromPrice)))}</span>}
                </p>
              </div>
            </div>
            {s.intro && <p className="relative mt-3 line-clamp-2 text-sm leading-relaxed text-[#f5ecd9]/55">{s.intro}</p>}
            <div className="relative mt-4 flex gap-2.5">
              <Link href={fromExplore(s.href)} className="ex-gold-btn flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-[15px] font-bold transition">{t("exBook")}<ArrowUpRight className="size-4" aria-hidden /></Link>
              <a href={directionsUrl({ lat: s.lat, lng: s.lng })} target="_blank" rel="noopener noreferrer" aria-label={t("exDirections")}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-sm font-medium text-[#f5ecd9]/85 transition hover:bg-white/10"><Navigation className="size-4" aria-hidden /><span>{t("exDirections")}</span></a>
            </div>
          </li>
        ))}
      </ul>

      {!loading && !error && items.length === 0 && (
        <div className="ex-glass mt-8 rounded-3xl px-6 py-12 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-[#d4af6a]/30 bg-[#d4af6a]/10"><Search className="size-6 text-[#d4af6a]" aria-hidden /></span>
          <p className="mx-auto mt-4 max-w-xs text-sm leading-relaxed text-[#f5ecd9]/65">{pos || q ? t("exNone") : t("exNoneAll")}</p>
        </div>
      )}
      {loading && items.length > 0 && <p className="mt-6 text-center text-sm text-[#f5ecd9]/50">{t("loading")}</p>}
      {hasMore && !loading && <div className="mt-5 flex justify-center"><button type="button" onClick={more} className="h-11 rounded-full border border-white/15 bg-white/5 px-6 text-sm font-semibold text-[#f5ecd9] transition hover:bg-white/10">{t("exMore")}</button></div>}
    </main>
  );
}
