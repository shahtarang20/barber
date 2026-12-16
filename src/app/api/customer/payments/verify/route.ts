import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { Payment } from "@/models/Payment";
import { confirmPaid } from "@/lib/payments";
import { fetchPayment, verifyCheckoutSignature } from "@/lib/razorpay";

const fail = (status: number, message: string) => NextResponse.json({ success: false, error: { message } }, { status });
const schema = z.object({ razorpay_order_id: z.string().max(60), razorpay_payment_id: z.string().max(60), razorpay_signature: z.string().max(200) });

/**
 * Step 2: the customer's browser reports a finished payment. We check the signature (proves it came from the gateway), ask the
 * gateway directly for the amount and state, and only then confirm. The webhook does the same job, so whichever arrives first wins.
 */
export async function POST(req: Request) {
  try {
    const customer = await getCustomerSession();
    if (!customer) return fail(401, "Please log in.");
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(400, "Payment details are missing.");
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;

    await connectToDatabase();
    const pay = await Payment.findOne({ orderId }).select("customerAccountId amountPaise").lean<{ customerAccountId: unknown; amountPaise: number } | null>();
    if (!pay || String(pay.customerAccountId) !== customer.accountId) return fail(404, "Payment not found.");
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) return fail(400, "We could not verify this payment.");

    const live = await fetchPayment(paymentId);
    if (live.order_id !== orderId) return fail(400, "We could not verify this payment.");
    // Not captured yet (still processing): the webhook confirms it; the page keeps asking /status.
    if (live.status !== "captured") return NextResponse.json({ success: true, data: { status: "PROCESSING" } });

    const result = await confirmPaid({ orderId, paymentId, amountPaise: live.amount });
    if (result.kind === "confirmed") return NextResponse.json({ success: true, data: { status: "CONFIRMED", booking: result.booking, serviceName: result.payment.serviceName, amountPaise: result.payment.amountPaise } });
    if (result.kind === "refunded") return NextResponse.json({ success: true, data: { status: "REFUNDED", message: `${result.reason} Your money is being refunded in full.` } });
    if (result.kind === "already") return NextResponse.json({ success: true, data: { status: result.payment.bookingId ? "CONFIRMED_ALREADY" : "PROCESSING" } });
    return fail(400, "We could not verify this payment.");
  } catch (err) {
    console.error("Payment verify error:", err);
    return fail(500, "Internal server error");
  }
}
