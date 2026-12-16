import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { Payment } from "@/models/Payment";
import { Booking } from "@/models/Booking";

/** Where a payment stands: the page asks this while the gateway / webhook is still finishing, and after a dropped connection. */
export async function GET(req: Request) {
  try {
    const customer = await getCustomerSession();
    if (!customer) return NextResponse.json({ success: false, error: { message: "Please log in." } }, { status: 401 });
    const orderId = new URL(req.url).searchParams.get("orderId") || "";
    await connectToDatabase();
    const pay = await Payment.findOne({ orderId: orderId.slice(0, 60) }).lean<{ customerAccountId: unknown; status: string; bookingId?: unknown; serviceName: string; amountPaise: number; refundStatus: string } | null>();
    if (!pay || String(pay.customerAccountId) !== customer.accountId) return NextResponse.json({ success: false, error: { message: "Payment not found." } }, { status: 404 });
    const booking = pay.bookingId ? await Booking.findById(pay.bookingId).select("bookingNumber date startTime endTime").lean<{ bookingNumber: string; date: string; startTime: string; endTime: string } | null>() : null;
    const status = booking ? "CONFIRMED" : pay.status === "PAID" ? (pay.refundStatus === "NONE" ? "PROCESSING" : "REFUNDED") : pay.status === "CREATED" ? "WAITING" : "EXPIRED";
    return NextResponse.json({ success: true, data: { status, booking, serviceName: pay.serviceName, amountPaise: pay.amountPaise } }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Payment status error:", err);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
