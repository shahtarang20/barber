import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { PaymentError, startCheckout } from "@/lib/payments";

const fail = (status: number, message: string, code?: string) => NextResponse.json({ success: false, error: { message, ...(code ? { code } : {}) } }, { status });
const schema = z.object({
  slotId: z.string().min(1).max(40),
  serviceId: z.string().min(1).max(40),
  shopSlug: z.string().max(80).optional(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
});

/** Step 1 of paying for a booking: hold the seat and create the gateway order. The customer must be logged in (their phone is verified). */
export async function POST(req: Request) {
  try {
    const customer = await getCustomerSession();
    if (!customer) return fail(401, "Please log in with your mobile number to pay.", "LOGIN_REQUIRED");
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(400, parsed.error.issues[0].message);
    await connectToDatabase();
    const data = await startCheckout({ customer, ...parsed.data });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PaymentError) return fail(err.status, err.message, err.code);
    console.error("Checkout error:", err);
    return fail(500, "Internal server error");
  }
}
