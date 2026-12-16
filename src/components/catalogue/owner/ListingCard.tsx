"use client";

import { useEffect, useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useTranslation } from "@/lib/i18n";
import { catalogueApi, type CatalogueScope } from "@/lib/catalogueClient";
import { directionsUrl } from "@/lib/geo";

interface Listing { listed: boolean; area: string; lat: number | null; lng: number | null }

/** Lets an owner put the shop on the map for the customer app: where it is, and whether it is shown. */
export function ListingCard({ scope }: { scope: CatalogueScope }) {
  const { t } = useTranslation();
  const [data, setData] = useState<Listing | null>(null);
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    catalogueApi<Listing>("GET", "/api/barber/listing", scope)
      .then((d) => { if (alive) { setData(d); setArea(d.area); } })
      .catch(() => { if (alive) setData({ listed: false, area: "", lat: null, lng: null }); });
    return () => { alive = false; };
  }, [scope]);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const d = await catalogueApi<Listing>("PUT", "/api/barber/listing", scope, body);
      setData(d);
      setArea(d.area);
      toast.add({ title: t("lstSaved"), type: "success" });
    } catch (err) {
      toast.add({ title: t("ownCouldNotSave"), description: (err as Error).message, type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const useHere = () => {
    if (!navigator.geolocation) { toast.add({ title: t("lstUnavailable"), type: "error" }); return; }
    setBusy(true);
    toast.add({ title: t("lstLocating"), type: "info" });
    navigator.geolocation.getCurrentPosition(
      (pos) => { setBusy(false); void save({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      (err) => { setBusy(false); toast.add({ title: err.code === err.PERMISSION_DENIED ? t("lstDenied") : t("lstUnavailable"), type: "error" }); },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  if (!data) return <p className="text-sm text-zinc-500">{t("loading")}</p>;
  const hasLocation = data.lat !== null && data.lng !== null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("lstIntro")}</p>

      <div className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <div className="flex items-center gap-2 text-sm font-medium"><MapPin className="size-4" aria-hidden />{t("lstLocation")}</div>
        <p className="text-sm text-zinc-500">
          {hasLocation ? t("lstSavedAt").replace("{lat}", data.lat!.toFixed(5)).replace("{lng}", data.lng!.toFixed(5)) : t("lstNotSet")}
        </p>
        <p className="text-xs text-zinc-500">{t("lstStandHere")}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={useHere} disabled={busy}>{hasLocation ? t("lstUpdateHere") : t("lstUseHere")}</Button>
          {hasLocation && (
            <>
              <a href={directionsUrl({ lat: data.lat!, lng: data.lng! })} target="_blank" rel="noopener noreferrer">
                <Button type="button" size="sm" variant="outline"><ExternalLink className="size-4" aria-hidden />{t("lstOpenMap")}</Button>
              </a>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => save({ lat: null, lng: null })}>{t("lstRemoveLoc")}</Button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="lst-area">{t("lstArea")}</Label>
        <div className="flex gap-2">
          <Input id="lst-area" value={area} maxLength={80} placeholder={t("lstAreaPh")} onChange={(e) => setArea(e.target.value)} />
          <Button type="button" variant="outline" disabled={busy || area.trim() === data.area} onClick={() => save({ area })}>{t("svcSaveChanges")}</Button>
        </div>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
        <input type="checkbox" className="mt-1 size-5" checked={data.listed} disabled={busy || (!hasLocation && !data.listed)} onChange={(e) => save({ listed: e.target.checked })} />
        <span>
          <span className="block text-sm font-medium">{t("lstShow")}</span>
          <span className="block text-xs text-zinc-500">{!hasLocation ? t("lstNeedLocation") : data.listed ? t("lstLive") : t("lstHidden")}</span>
        </span>
      </label>
    </div>
  );
}
