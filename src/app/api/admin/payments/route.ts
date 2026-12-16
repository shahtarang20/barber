import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { Payment } from "@/models/Payment";
import { User } from "@/models/User";
import { Shop } from "@/models/Shop";
import mongoose from "mongoose";

/** Admin: what the platform earned. Totals are for money that is paid, has a booking, and has not been refunded. */
export async function GET(req: Request) {
  try {
    const payload = await requireAuth(["ADMIN"]);
    if (!payload) return NextResponse.json({ success: false, error: { message: "Unauthorized: Admins only" } }, { status: 401 });
    await connectToDatabase();
    const sp = new URL(req.url).searchParams;
    const page = Math.max(parseInt(sp.get("page") || "1") || 1, 1);
    const limit = Math.min(Math.max(parseInt(sp.get("limit") || "25") || 25, 1), 100);

    const live = { status: "PAID", bookingId: { $exists: true }, refundStatus: { $in: ["NONE", "FAILED", "PENDING"] } };
    // IST month start (UTC+5:30) for "this month".
    const ist = new Date(Date.now() + 5.5 * 3600_000);
    const monthStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3600_000);
    const sum = (match: object) => Payment.aggregate([{ $match: match }, { $group: { _id: null, count: { $sum: 1 }, gross: { $sum: "$amountPaise" }, commission: { $sum: "$commissionPaise" }, shop: { $sum: "$shopPaise" } } }]);

    const [month, all, refunds, total, rows] = await Promise.all([
      sum({ ...live, paidAt: { $gte: monthStart } }),
      sum(live),
      Payment.countDocuments({ status: "PAID", refundStatus: { $in: ["PENDING", "FAILED"] } }),
      Payment.countDocuments({}),
      Payment.find({}).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .select("status serviceName customerName phone amountPaise commissionPaise shopPaise refundStatus refundReason ownerType ownerId createdAt paidAt").lean<{ _id: unknown; status: string; serviceName: string; customerName: string; phone: string; amountPaise: number; commissionPaise: number; shopPaise: number; refundStatus: string; refundReason?: string; ownerType: "BARBER" | "SHOP"; ownerId: mongoose.Types.ObjectId; createdAt: Date; paidAt?: Date }[]>(),
    ]);
    const [barbers, shops] = await Promise.all([
      User.find({ _id: { $in: rows.filter((r) => r.ownerType === "BARBER").map((r) => r.ownerId) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>(),
      Shop.find({ _id: { $in: rows.filter((r) => r.ownerType === "SHOP").map((r) => r.ownerId) } }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string }[]>(),
    ]);
    const names = new Map([...barbers, ...shops].map((x) => [String(x._id), x.name]));
    const t = (a: { count: number; gross: number; commission: number; shop: number }[]) => ({ count: a[0]?.count ?? 0, grossPaise: a[0]?.gross ?? 0, commissionPaise: a[0]?.commission ?? 0, shopPaise: a[0]?.shop ?? 0 });
    return NextResponse.json({
      success: true,
      data: {
        thisMonth: t(month), allTime: t(all), refundsToCheck: refunds,
        rows: rows.map((r) => ({ id: String(r._id), status: r.status, service: r.serviceName, customer: r.customerName, phone: r.phone, amountPaise: r.amountPaise, commissionPaise: r.commissionPaise, shopPaise: r.shopPaise, refundStatus: r.refundStatus, refundReason: r.refundReason || "", shop: names.get(String(r.ownerId)) || "", createdAt: r.createdAt, paidAt: r.paidAt })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("Admin payments error:", err);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
