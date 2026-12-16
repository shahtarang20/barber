import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit } from "@/lib/rateLimit";
import { User } from "@/models/User";
import { Shop } from "@/models/Shop";
import { PayoutAccount } from "@/models/PayoutAccount";
import { AuditLog } from "@/models/AuditLog";
import { defaultCommissionBps } from "@/lib/payments";

const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });

const schema = z.object({
  ownerType: z.enum(["BARBER", "SHOP"]),
  /** The barber's link name (slug) or the shop's. */
  slug: z.string().trim().min(1).max(80),
  razorpayAccountId: z.string().trim().regex(/^acc_[A-Za-z0-9]{6,40}$/, "That does not look like a Razorpay account id (it starts with acc_).").optional(),
  status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]).optional(),
  /** Percent, e.g. 3 or 2.5. Empty/null = the platform default. */
  commissionPercent: z.number().min(0).max(50).nullable().optional(),
  note: z.string().max(200).optional(),
});

/** Admin: every payout account with the shop's name. */
export async function GET() {
  try {
    const payload = await requireAuth(["ADMIN"]);
    if (!payload) return fail("Unauthorized: Admins only", 401);
    await connectToDatabase();
    const accounts = await PayoutAccount.find({}).sort({ updatedAt: -1 }).limit(500).lean<{ _id: unknown; ownerType: "BARBER" | "SHOP"; ownerId: mongoose.Types.ObjectId; razorpayAccountId?: string; status: string; acceptOnline: boolean; commissionBps?: number; note?: string }[]>();
    const barbers = await User.find({ _id: { $in: accounts.filter((a) => a.ownerType === "BARBER").map((a) => a.ownerId) } }).select("name slug").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string }[]>();
    const shops = await Shop.find({ _id: { $in: accounts.filter((a) => a.ownerType === "SHOP").map((a) => a.ownerId) } }).select("name slug").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string }[]>();
    const names = new Map([...barbers, ...shops].map((x) => [String(x._id), x]));
    return NextResponse.json({
      success: true,
      data: { defaultPercent: defaultCommissionBps() / 100, accounts: accounts.map((a) => ({ id: String(a._id), ownerType: a.ownerType, name: names.get(String(a.ownerId))?.name || "(deleted)", slug: names.get(String(a.ownerId))?.slug || "", razorpayAccountId: a.razorpayAccountId || "", status: a.status, acceptOnline: a.acceptOnline, commissionPercent: a.commissionBps === undefined ? null : a.commissionBps / 100, note: a.note || "" })) },
    });
  } catch (err) {
    console.error("Admin payouts list error:", err);
    return fail("Internal server error", 500);
  }
}

/** Admin: link a shop's Razorpay account, activate or suspend it, and set a special commission. */
export async function PUT(req: Request) {
  try {
    const payload = await requireAuth(["ADMIN"]);
    if (!payload) return fail("Unauthorized: Admins only", 401);
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const d = parsed.data;
    await connectToDatabase();
    if (!(await rateLimit(`payout-admin:${payload.userId}`, 60, 60_000))) return fail("Too many changes too quickly. Wait a minute.", 429);

    const owner = d.ownerType === "SHOP"
      ? await Shop.findOne({ slug: d.slug }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string } | null>()
      : await User.findOne({ slug: d.slug, role: "BARBER" }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string } | null>();
    if (!owner) return fail(`No ${d.ownerType === "SHOP" ? "shop" : "barber"} with the link name "${d.slug}".`, 404);

    const filter = { ownerType: d.ownerType, ownerId: owner._id };
    const existing = await PayoutAccount.findOne(filter).select("razorpayAccountId").lean<{ razorpayAccountId?: string } | null>();
    const status = d.status ?? "PENDING";
    if (status === "ACTIVE" && !(d.razorpayAccountId || existing?.razorpayAccountId)) return fail("Add the Razorpay account id before activating.");

    const set: Record<string, unknown> = { status };
    const unset: Record<string, 1> = {};
    if (d.razorpayAccountId !== undefined) set.razorpayAccountId = d.razorpayAccountId;
    if (d.note !== undefined) set.note = d.note;
    if (d.commissionPercent === null) unset.commissionBps = 1;
    else if (d.commissionPercent !== undefined) set.commissionBps = Math.round(d.commissionPercent * 100);
    if (status !== "ACTIVE") set.acceptOnline = false; // a suspended or pending account never takes payments

    try {
      await PayoutAccount.findOneAndUpdate(filter, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $setOnInsert: filter }, { upsert: true });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return fail("That Razorpay account is already linked to another shop.", 409);
      throw e;
    }
    const admin = await User.findById(payload.userId).select("name").lean<{ name: string } | null>();
    await AuditLog.create({ action: "PAYOUT_ACCOUNT_SET", actorId: payload.userId, actorName: admin?.name || "Admin", targetId: owner._id, targetName: owner.name, metadata: { ownerType: d.ownerType, status, account: d.razorpayAccountId ?? existing?.razorpayAccountId, commissionPercent: d.commissionPercent } }).catch((e: unknown) => console.error("Audit failed:", e));
    return NextResponse.json({ success: true, data: { name: owner.name } });
  } catch (err) {
    console.error("Admin payout save error:", err);
    return fail("Internal server error", 500);
  }
}
