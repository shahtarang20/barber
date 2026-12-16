import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { CatalogueError, resolveScope } from "@/lib/catalogue";
import { Payment } from "@/models/Payment";

/** The owner's online earnings: recent payments and totals (paid, not refunded). */
export async function GET(req: Request) {
  try {
    const payload = await requireAuth(["BARBER"]);
    if (!payload) return NextResponse.json({ success: false, error: { message: "Unauthorized" } }, { status: 401 });
    await connectToDatabase();
    const scope = await resolveScope(payload.userId, new URL(req.url).searchParams.get("scope"), "analytics");
    if (scope.role !== "OWNER") return NextResponse.json({ success: false, error: { message: "Only the owner can see payments." } }, { status: 403 });
    const mine = { ownerType: scope.ownerType, ownerId: scope.ownerId };

    const [recent, totals] = await Promise.all([
      Payment.find({ ...mine, status: "PAID" }).sort({ paidAt: -1 }).limit(50)
        .select("serviceName customerName amountPaise commissionPaise shopPaise paidAt refundStatus bookingId").lean<{ _id: unknown; serviceName: string; customerName: string; amountPaise: number; commissionPaise: number; shopPaise: number; paidAt?: Date; refundStatus: string }[]>(),
      Payment.aggregate([
        { $match: { ...mine, status: "PAID", refundStatus: { $in: ["NONE", "FAILED", "PENDING"] }, bookingId: { $exists: true } } },
        { $group: { _id: null, count: { $sum: 1 }, gross: { $sum: "$amountPaise" }, commission: { $sum: "$commissionPaise" }, net: { $sum: "$shopPaise" } } },
      ]),
    ]);
    const t = totals[0] || { count: 0, gross: 0, commission: 0, net: 0 };
    return NextResponse.json({ success: true, data: { totals: { count: t.count, grossPaise: t.gross, commissionPaise: t.commission, netPaise: t.net }, recent } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof CatalogueError) return NextResponse.json({ success: false, error: { message: err.message } }, { status: err.status });
    console.error("Owner payments error:", err);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
