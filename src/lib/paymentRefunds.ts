import { Payment, type IPayment } from "@/models/Payment";
import { RazorpayError, refundPayment } from "@/lib/razorpay";

/**
 * Giving money back. Kept apart from the rest of the payment code so the cancel logic can call it without a circular import.
 * Never throws: a refund that cannot be done right now is marked FAILED and is retried by the cron job.
 */
export async function executeRefund(pay: Pick<IPayment, "_id" | "paymentId" | "amountPaise">): Promise<void> {
  try {
    if (!pay.paymentId) throw new RazorpayError("No payment id to refund");
    const refund = await refundPayment(pay.paymentId, pay.amountPaise, `rf_${String(pay._id)}`);
    await Payment.updateOne({ _id: pay._id }, { $set: { refundStatus: "DONE", refundId: refund.id, refundedPaise: refund.amount ?? pay.amountPaise } });
  } catch (err) {
    console.error("Refund failed (will be retried):", String(pay._id), err instanceof Error ? err.message : err);
    await Payment.updateOne({ _id: pay._id }, { $set: { refundStatus: "FAILED" } });
  }
}

/**
 * A booking was cancelled: if it was paid online, the customer gets the full amount back (and the shop's share is reversed with it).
 * A no-show or a completed visit is not refunded; only cancellations come through here.
 */
export async function refundForBooking(bookingId: unknown, reason: string): Promise<void> {
  try {
    const pay = await Payment.findOneAndUpdate(
      { bookingId, status: "PAID", refundStatus: { $in: ["NONE", "FAILED"] } },
      { $set: { refundStatus: "PENDING", refundReason: reason.slice(0, 120) } },
      { returnDocument: "after" }
    );
    if (pay) await executeRefund(pay);
  } catch (err) {
    console.error("Could not start refund for booking", String(bookingId), err);
  }
}
