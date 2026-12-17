import mongoose from "mongoose";
import { CatalogueSettings } from "@/models/CatalogueSettings";
import { BarberService } from "@/models/BarberService";
import { User } from "@/models/User";
import { PayoutAccount } from "@/models/PayoutAccount";
import { paymentsConfigured } from "@/lib/razorpay";
import { Shop } from "@/models/Shop";
import { distanceMetres, type LatLng } from "@/lib/geo";

export interface NearbyItem {
  type: "BARBER" | "SHOP";
  slug: string;
  name: string;
  /** The page where the customer books (the existing booking page of that barber / shop). */
  href: string;
  area: string;
  address: string;
  logoUrl: string;
  intro: string;
  brandColor: string;
  lat: number;
  lng: number;
  /** null when the customer's position is not known. */
  distanceM: number | null;
  /** Lowest published price in the catalogue, if the owner has priced services. */
  fromPrice: number | null;
  /** The customer can pay for a booking here online (the same rule that shows "Pay online" on the booking page). */
  onlinePay: boolean;
}

/** How many candidates are looked at before the name search and the page are applied. */
const CANDIDATES = 300;

interface Candidate {
  ownerType: "BARBER" | "SHOP";
  ownerId: mongoose.Types.ObjectId;
  location: { coordinates: [number, number] };
  area?: string; address?: string; logoUrl?: string; intro?: string; brandColor?: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Listed shops and barbers, nearest first (or by name when the customer's position is unknown).
 * `radiusKm` only applies when a position is given. Suspended accounts and inactive shops are never returned.
 */
export async function findNearby(opts: { at: LatLng | null; radiusKm: number; q: string; page: number; limit: number }): Promise<{ items: NearbyItem[]; hasMore: boolean }> {
  const { at, radiusKm, q, page, limit } = opts;
  const fields = "ownerType ownerId location area address logoUrl intro brandColor";

  let candidates: Candidate[];
  if (at) {
    candidates = await CatalogueSettings.aggregate([
      { $geoNear: { near: { type: "Point", coordinates: [at.lng, at.lat] }, distanceField: "distanceM", maxDistance: radiusKm * 1000, spherical: true, key: "location", query: { listed: true } } },
      { $limit: CANDIDATES },
      { $project: Object.fromEntries([...fields.split(" "), "distanceM"].map((f) => [f, 1])) },
    ]);
  } else {
    candidates = await CatalogueSettings.find({ listed: true, "location.coordinates.1": { $exists: true } }).select(fields).limit(CANDIDATES).lean<Candidate[]>();
  }
  if (!candidates.length) return { items: [], hasMore: false };

  const barberIds = candidates.filter((c) => c.ownerType === "BARBER").map((c) => c.ownerId);
  const shopIds = candidates.filter((c) => c.ownerType === "SHOP").map((c) => c.ownerId);
  const [barbers, shops] = await Promise.all([
    barberIds.length ? User.find({ _id: { $in: barberIds }, role: "BARBER", isActive: true }).select("name slug").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string }[]>() : [],
    shopIds.length ? Shop.find({ _id: { $in: shopIds }, isActive: true }).select("name slug ownerId").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string; ownerId: mongoose.Types.ObjectId }[]>() : [],
  ]);
  // A shop whose owner is suspended is gone too.
  const owners = shops.length ? await User.find({ _id: { $in: shops.map((s) => s.ownerId) }, isActive: true }).select("_id").lean<{ _id: mongoose.Types.ObjectId }[]>() : [];
  const activeOwner = new Set(owners.map((o) => String(o._id)));
  const barberById = new Map(barbers.map((b) => [String(b._id), b]));
  const shopById = new Map(shops.filter((s) => activeOwner.has(String(s.ownerId))).map((s) => [String(s._id), s]));

  const rx = q ? new RegExp(escapeRegex(q), "i") : null;
  let rows = candidates.flatMap((c): { item: NearbyItem; ownerId: mongoose.Types.ObjectId }[] => {
    const e = c.ownerType === "SHOP" ? shopById.get(String(c.ownerId)) : barberById.get(String(c.ownerId));
    if (!e) return [];
    if (rx && !rx.test(e.name) && !rx.test(c.area || "") && !rx.test(c.address || "")) return [];
    const [lng, lat] = c.location.coordinates;
    const distanceM = at ? Math.round((c as Candidate & { distanceM?: number }).distanceM ?? distanceMetres(at, { lat, lng })) : null;
    const item: NearbyItem = {
      type: c.ownerType, slug: e.slug, name: e.name, href: `/${c.ownerType === "SHOP" ? "s" : "b"}/${e.slug}`,
      area: c.area || "", address: c.address || "", logoUrl: c.logoUrl || "", intro: c.intro || "", brandColor: c.brandColor || "",
      lat, lng, distanceM, fromPrice: null, onlinePay: false,
    };
    return [{ item, ownerId: c.ownerId }];
  });

  rows = at ? rows.sort((a, b) => (a.item.distanceM ?? 0) - (b.item.distanceM ?? 0)) : rows.sort((a, b) => a.item.name.localeCompare(b.item.name));
  const start = (page - 1) * limit;
  const pageRows = rows.slice(start, start + limit);
  const hasMore = rows.length > start + limit;

  // "From ₹X" for just the cards being sent.
  if (pageRows.length) {
    const prices = await BarberService.aggregate([
      { $match: { ownerId: { $in: pageRows.map((r) => r.ownerId) }, status: "PUBLISHED", priceType: { $in: ["FIXED_PRICE", "STARTING_FROM"] }, price: { $gt: 0 } } },
      { $group: { _id: { t: "$ownerType", o: "$ownerId" }, min: { $min: "$price" } } },
    ]);
    const min = new Map<string, number>(prices.map((p: { _id: { t: string; o: mongoose.Types.ObjectId }; min: number }) => [`${p._id.t}:${p._id.o}`, p.min]));
    for (const r of pageRows) r.item.fromPrice = min.get(`${r.item.type}:${r.ownerId}`) ?? null;

    // The "Pay online" mark: one lookup for the whole page, never one per shop.
    if (paymentsConfigured()) {
      const accounts = await PayoutAccount.find({ ownerId: { $in: pageRows.map((r) => r.ownerId) }, status: "ACTIVE", acceptOnline: true, razorpayAccountId: { $exists: true, $ne: "" } })
        .select("ownerType ownerId").lean<{ ownerType: string; ownerId: mongoose.Types.ObjectId }[]>();
      const online = new Set(accounts.map((a) => `${a.ownerType}:${a.ownerId}`));
      for (const r of pageRows) r.item.onlinePay = online.has(`${r.item.type}:${r.ownerId}`);
    }
  }
  return { items: pageRows.map((r) => r.item), hasMore };
}
