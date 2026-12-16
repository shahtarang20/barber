import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { coarsen, parseLatLng } from "@/lib/geo";
import { findNearby } from "@/lib/nearby";

/**
 * "Shops near me" for the customer app. Works without a position too (then A to Z), for people who refuse location.
 * The customer's position is rounded to about 100 m before it is used and is never stored or logged by this route.
 */
export async function GET(req: Request) {
  try {
    if (!(await rateLimit(`explore-nearby:${getClientIp(req)}`, 120, 60_000, { local: true }))) {
      return NextResponse.json({ success: false, error: { message: "Too many requests. Please try again shortly." } }, { status: 429 });
    }
    const sp = new URL(req.url).searchParams;
    const hasPos = sp.get("lat") !== null || sp.get("lng") !== null;
    const parsed = parseLatLng(sp.get("lat"), sp.get("lng"));
    if (hasPos && !parsed) return NextResponse.json({ success: false, error: { message: "That location is not valid." } }, { status: 400 });

    const radiusKm = Math.min(Math.max(Number(sp.get("radiusKm")) || 10, 1), 50);
    const page = Math.max(parseInt(sp.get("page") || "1") || 1, 1);
    const limit = Math.min(Math.max(parseInt(sp.get("limit") || "20") || 20, 1), 30);
    const q = (sp.get("q") || "").trim().slice(0, 50);

    await connectToDatabase();
    const { items, hasMore } = await findNearby({ at: parsed ? coarsen(parsed) : null, radiusKm, q, page, limit });
    // Depends on where the customer stands: never shared between people.
    return NextResponse.json({ success: true, data: items, pagination: { page, limit, hasMore } }, { headers: { "Cache-Control": "private, max-age=30" } });
  } catch (error) {
    console.error("Nearby search error:", error);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
