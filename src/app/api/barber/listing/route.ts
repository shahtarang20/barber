import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit } from "@/lib/rateLimit";
import { CatalogueError, resolveScope } from "@/lib/catalogue";
import { CatalogueSettings } from "@/models/CatalogueSettings";
import { parseLatLng, toGeoPoint } from "@/lib/geo";

const ok = (data: unknown) => NextResponse.json({ success: true, data });
const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });

const schema = z.object({
  listed: z.boolean().optional(),
  // null clears the saved location.
  lat: z.union([z.number(), z.string(), z.null()]).optional(),
  lng: z.union([z.number(), z.string(), z.null()]).optional(),
  area: z.string().max(80).optional(),
});

type Doc = { listed?: boolean; area?: string; location?: { coordinates?: number[] } } | null;
const present = (d: Doc) => {
  const c = d?.location?.coordinates;
  return { listed: !!d?.listed, area: d?.area || "", lat: c && c.length === 2 ? c[1] : null, lng: c && c.length === 2 ? c[0] : null };
};

/**
 * The shop's place in the customer app ("shops near me"): where it is and whether it is shown.
 * Works on the owner's own page (scope=me) or the shop page (scope=shop, owner or allowed staff).
 * Unlike the catalogue endpoints this does not depend on the catalogue switch: finding customers must not be gated by it.
 */
async function guarded(req: Request, write: boolean) {
  const payload = await requireAuth(["BARBER"]);
  if (!payload) return { error: fail("Unauthorized", 401) } as const;
  await connectToDatabase();
  if (write && !(await rateLimit(`listing-write:${payload.userId}`, 30, 60_000))) return { error: fail("Too many changes too quickly. Please wait a minute.", 429) } as const;
  const scope = await resolveScope(payload.userId, new URL(req.url).searchParams.get("scope"));
  if (write && scope.role === "STAFF_BASIC") return { error: fail("This needs the shop owner or full-access staff.", 403) } as const;
  return { scope } as const;
}

export async function GET(req: Request) {
  try {
    const g = await guarded(req, false);
    if ("error" in g) return g.error;
    const doc = await CatalogueSettings.findOne({ ownerType: g.scope.ownerType, ownerId: g.scope.ownerId }).select("listed area location").lean<Doc>();
    return ok(present(doc));
  } catch (err) {
    if (err instanceof CatalogueError) return fail(err.message, err.status);
    console.error("Listing read error:", err);
    return fail("Internal server error", 500);
  }
}

export async function PUT(req: Request) {
  try {
    const g = await guarded(req, true);
    if ("error" in g) return g.error;
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const d = parsed.data;
    const filter = { ownerType: g.scope.ownerType, ownerId: g.scope.ownerId };

    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    if (d.area !== undefined) {
      if (d.area.trim()) set.area = d.area.trim();
      else unset.area = 1;
    }
    if (d.lat === null || d.lng === null) {
      unset.location = 1;
      set.listed = false; // without a place there is nothing to list
    } else if (d.lat !== undefined || d.lng !== undefined) {
      const p = parseLatLng(d.lat, d.lng);
      if (!p) return fail("That location does not look right. Please try 'Use my current location' again.");
      set.location = toGeoPoint(p);
    }
    if (d.listed !== undefined) set.listed = d.listed;

    if (set.listed === true) {
      const existing = await CatalogueSettings.findOne(filter).select("location").lean<Doc>();
      const willHaveLocation = set.location !== undefined || !!existing?.location?.coordinates?.length;
      if (!willHaveLocation) return fail("Set your shop location first, then switch this on.");
    }

    const update: Record<string, unknown> = { $setOnInsert: { ownerType: g.scope.ownerType, ownerId: g.scope.ownerId } };
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;
    const saved = await CatalogueSettings.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).select("listed area location").lean<Doc>();
    return ok(present(saved));
  } catch (err) {
    if (err instanceof CatalogueError) return fail(err.message, err.status);
    console.error("Listing save error:", err);
    return fail("Internal server error", 500);
  }
}
