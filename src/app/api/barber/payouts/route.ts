import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit } from "@/lib/rateLimit";
import { CatalogueError, resolveScope } from "@/lib/catalogue";
import { PayoutAccount } from "@/models/PayoutAccount";
import { defaultCommissionBps } from "@/lib/payments";
import { paymentsConfigured } from "@/lib/razorpay";

const ok = (data: unknown) => NextResponse.json({ success: true, data });
const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });

type Doc = { razorpayAccountId?: string; status?: string; acceptOnline?: boolean; commissionBps?: number } | null;
const present = (d: Doc) => ({
  /** The platform has switched on the payment gateway at all. */
  gateway: paymentsConfigured(),
  /** The admin has linked this shop's bank account. */
  linked: !!d?.razorpayAccountId,
  status: d?.status || "PENDING",
  acceptOnline: !!d?.acceptOnline,
  commissionPercent: (d?.commissionBps ?? defaultCommissionBps()) / 100,
});

async function guarded(req: Request, write: boolean) {
  const payload = await requireAuth(["BARBER"]);
  if (!payload) return { error: fail("Unauthorized", 401) } as const;
  await connectToDatabase();
  if (write && !(await rateLimit(`payout-write:${payload.userId}`, 20, 60_000))) return { error: fail("Too many changes too quickly. Please wait a minute.", 429) } as const;
  const scope = await resolveScope(payload.userId, new URL(req.url).searchParams.get("scope"), "analytics");
  // Money settings and numbers: the owner only (not staff), whatever access staff were given to the catalogue.
  if (scope.role !== "OWNER") return { error: fail("Only the owner can see or change payment settings.", 403) } as const;
  return { scope } as const;
}

/** The owner's view of online payments: is it set up, and is it switched on. Linking the bank account itself is done by the platform admin. */
export async function GET(req: Request) {
  try {
    const g = await guarded(req, false);
    if ("error" in g) return g.error;
    return ok(present(await PayoutAccount.findOne({ ownerType: g.scope.ownerType, ownerId: g.scope.ownerId }).lean<Doc>()));
  } catch (err) {
    if (err instanceof CatalogueError) return fail(err.message, err.status);
    console.error("Payout read error:", err);
    return fail("Internal server error", 500);
  }
}

export async function PUT(req: Request) {
  try {
    const g = await guarded(req, true);
    if ("error" in g) return g.error;
    const parsed = z.object({ acceptOnline: z.boolean() }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail("Invalid request.");
    const filter = { ownerType: g.scope.ownerType, ownerId: g.scope.ownerId };
    const existing = await PayoutAccount.findOne(filter).lean<Doc>();
    if (parsed.data.acceptOnline && (!existing?.razorpayAccountId || existing.status !== "ACTIVE")) return fail("Your payout account is not active yet. Please contact support to finish setting it up.", 400);
    const saved = await PayoutAccount.findOneAndUpdate(filter, { $set: { acceptOnline: parsed.data.acceptOnline }, $setOnInsert: filter }, { upsert: true, returnDocument: "after" }).lean<Doc>();
    return ok(present(saved));
  } catch (err) {
    if (err instanceof CatalogueError) return fail(err.message, err.status);
    console.error("Payout save error:", err);
    return fail("Internal server error", 500);
  }
}
