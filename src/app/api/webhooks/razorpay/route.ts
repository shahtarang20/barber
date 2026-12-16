import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/mongodb";
import { confirmPaid, markRefundProcessed } from "@/lib/payments";
import { verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay calls this when money moves. The body is signed with the webhook secret; an unsigned or altered call is refused.
 * Events are repeated by Razorpay until we answer 200, so every handler is safe to run twice.
 * In the Razorpay dashboard subscribe to: payment.captured, order.paid, refund.processed.
 */
export async function POST(req: Request) {
  const raw = await req.text(); // the signature covers the exact bytes, so read the body as text before parsing it
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ success: false }, { status: 400 });
  }
  try {
    const event = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number } }; refund?: { entity?: { id?: string; payment_id?: string; amount?: number } } } };
    await connectToDatabase();
    const pe = event.payload?.payment?.entity;
    if ((event.event === "payment.captured" || event.event === "order.paid") && pe?.id && pe.order_id && typeof pe.amount === "number") {
      await confirmPaid({ orderId: pe.order_id, paymentId: pe.id, amountPaise: pe.amount });
    } else if (event.event === "refund.processed") {
      const re = event.payload?.refund?.entity;
      if (re?.id && re.payment_id) await markRefundProcessed(re.payment_id, re.id, re.amount ?? 0);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    // A 500 makes Razorpay try again later, which is what we want for a temporary database problem.
    console.error("Razorpay webhook error:", err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
