import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { cancelPending } from "@/lib/payments";

/** The customer closed the payment window without paying: free the seat that was held for them. */
export async function POST(req: Request) {
  try {
    const customer = await getCustomerSession();
    if (!customer) return NextResponse.json({ success: false, error: { message: "Please log in." } }, { status: 401 });
    const parsed = z.object({ orderId: z.string().min(1).max(60) }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, error: { message: "Invalid request." } }, { status: 400 });
    await connectToDatabase();
    return NextResponse.json({ success: true, data: { released: await cancelPending(parsed.data.orderId, customer.accountId) } });
  } catch (err) {
    console.error("Payment cancel error:", err);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
