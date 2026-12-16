import mongoose from "mongoose";
import { Slot } from "@/models/Slot";
import { User } from "@/models/User";
import { Shop } from "@/models/Shop";
import { BarberService } from "@/models/BarberService";
import { Payment, type IPayment } from "@/models/Payment";
import { PayoutAccount } from "@/models/PayoutAccount";
import { loadServiceForBooking } from "@/lib/cataloguePublic";
import { createConfirmedBooking } from "@/lib/createBooking";
import { markSlotFullIfFull, releaseClaimedSeat } from "@/lib/cancelBooking";
import { heldByOthersExpr } from "@/lib/waitlistHold";
import { minutesUntilSlot } from "@/lib/istTime";
import { rateLimit } from "@/lib/rateLimit";
import { rupeesToPaise, splitPayment } from "@/lib/money";
import { RazorpayError, createOrder, paymentsConfigured, razorpayKeyId } from "@/lib/razorpay";
import { executeRefund } from "@/lib/paymentRefunds";
import { notifyBarber } from "@/lib/realtime";
import { pushToBarberLater } from "@/lib/push";
import type { CustomerSession } from "@/lib/customerAuth";

/** How long the customer's seat is kept while they pay. */
export const PAY_HOLD_MINUTES = 10;

export class PaymentError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Platform commission, in basis points. PLATFORM_FEE_PERCENT=3 -> 300. */
export function defaultCommissionBps(): number {
  const pct = Number(process.env.PLATFORM_FEE_PERCENT ?? "3");
  return Number.isFinite(pct) && pct >= 0 && pct <= 50 ? Math.round(pct * 100) : 300;
}

export const feeBorneBy = (): "platform" | "shop" => (process.env.GATEWAY_FEE_BORNE_BY === "shop" ? "shop" : "platform");

type Owner = { ownerType: "BARBER" | "SHOP"; ownerId: mongoose.Types.ObjectId | string };

/** The owner's payout account if it can take online payments right now (admin linked it AND the owner switched it on). */
export async function activePayout(o: Owner) {
  return PayoutAccount.findOne({ ownerType: o.ownerType, ownerId: o.ownerId, status: "ACTIVE", acceptOnline: true, razorpayAccountId: { $exists: true, $ne: "" } })
    .lean<{ razorpayAccountId: string; commissionBps?: number } | null>();
}

/** True when a customer can pay online for this barber's / shop's services (used to show the "Pay online" button). */
export async function onlinePaymentsAvailable(o: Owner): Promise<boolean> {
  return paymentsConfigured() && !!(await activePayout(o));
}

export interface CheckoutInput {
  customer: CustomerSession;
  slotId: string;
  serviceId: string;
  shopSlug?: string;
  name: string;
}

export interface CheckoutResult {
  orderId: string;
  keyId: string;
  amountPaise: number;
  currency: "INR";
  businessName: string;
  description: string;
  prefill: { name: string; contact: string };
  expiresAt: string;
}

/** Seat claim: the same one-step rule the free booking uses (never takes a seat held for a waitlisted person). */
async function claimSeat(slotId: unknown, phone: string, now: Date) {
  return Slot.findOneAndUpdate(
    { _id: slotId, status: "AVAILABLE", $expr: { $lt: ["$bookingsCount", { $subtract: ["$capacity", heldByOthersExpr(phone, now)] }] } },
    { $inc: { bookingsCount: 1 }, $pull: { holds: { phone } } },
    { returnDocument: "after" }
  );
}

/**
 * Starts a payment: checks everything, holds the seat, and creates the gateway order that splits the money.
 * Nothing is charged here; the customer pays in the gateway's window, and the booking is created when that is confirmed.
 */
export async function startCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  if (!paymentsConfigured()) throw new PaymentError(503, "PAYMENTS_OFF", "Online payment is not available right now.");
  const { customer, slotId, serviceId } = input;
  if (!mongoose.isValidObjectId(slotId)) throw new PaymentError(409, "SLOT_ALREADY_BOOKED", "Sorry, this slot is fully booked or unavailable. Please choose another time.");
  if (!(await rateLimit(`pay-start:${customer.accountId}`, 10, 10 * 60_000))) throw new PaymentError(429, "RATE_LIMITED", "Too many payment attempts. Please wait a few minutes.");

  const slot = await Slot.findById(slotId).select("barberId date startTime endTime status").lean<{ _id: mongoose.Types.ObjectId; barberId: mongoose.Types.ObjectId; date: string; startTime: string; endTime: string } | null>();
  if (!slot) throw new PaymentError(409, "SLOT_ALREADY_BOOKED", "Sorry, this slot is fully booked or unavailable. Please choose another time.");
  const barber = await User.findById(slot.barberId).select("name isActive").lean<{ name: string; isActive?: boolean } | null>();
  if (!barber || barber.isActive === false) throw new PaymentError(410, "BARBER_INACTIVE", "This barber is no longer accepting bookings.");

  let viaShop: { _id: mongoose.Types.ObjectId; name: string } | null = null;
  if (input.shopSlug) {
    viaShop = await Shop.findOne({ slug: input.shopSlug, isActive: true, barberIds: slot.barberId }).select("name").lean<{ _id: mongoose.Types.ObjectId; name: string } | null>();
  }

  const service = await loadServiceForBooking(serviceId, slot.barberId, viaShop?._id);
  if (!service) throw new PaymentError(409, "SERVICE_UNAVAILABLE", "This service is no longer available. Please choose another service.");
  const svc = await BarberService.findById(service.serviceId).select("priceType").lean<{ priceType?: string } | null>();
  const amountPaise = svc?.priceType === "FIXED_PRICE" ? rupeesToPaise(service.price) : null;
  if (!amountPaise) throw new PaymentError(400, "NOT_PAYABLE_ONLINE", "This service has no fixed price, so it cannot be paid online. Please book it without paying.");

  const owner: Owner = viaShop ? { ownerType: "SHOP", ownerId: viaShop._id } : { ownerType: "BARBER", ownerId: slot.barberId };
  const payout = await activePayout(owner);
  if (!payout) throw new PaymentError(400, "ONLINE_PAYMENT_OFF", "This shop does not take online payments right now.");

  await expireStale({ slotId: slot._id }); // give back seats abandoned earlier, so this customer is not blocked by them

  const now = new Date();
  const claimed = await claimSeat(slot._id, customer.phone, now);
  if (!claimed) throw new PaymentError(409, "SLOT_ALREADY_BOOKED", "Sorry, this slot is fully booked or unavailable. Please choose another time.");
  if (minutesUntilSlot(slot.date, slot.startTime) < 0) {
    await releaseClaimedSeat(slot._id);
    throw new PaymentError(410, "SLOT_PASSED", "This slot has already passed. Please choose another time.");
  }
  if (claimed.bookingsCount >= claimed.capacity) await markSlotFullIfFull(slot._id);

  const commissionBps = payout.commissionBps ?? defaultCommissionBps();
  const split = splitPayment(amountPaise, { commissionBps, feeBorneBy: feeBorneBy() });
  const _id = new mongoose.Types.ObjectId();
  const name = input.name.trim() || customer.name || "Customer";
  try {
    const order = await createOrder({
      amountPaise, receipt: String(_id), accountId: payout.razorpayAccountId, shopPaise: split.shopPaise,
      notes: { ref: String(_id), slot: String(slot._id), service: service.name.slice(0, 40) },
    });
    const expiresAt = new Date(now.getTime() + PAY_HOLD_MINUTES * 60_000);
    await Payment.create({
      _id, orderId: order.id, status: "CREATED", slotId: slot._id, barberId: slot.barberId, ownerType: owner.ownerType, ownerId: owner.ownerId,
      accountId: payout.razorpayAccountId, customerAccountId: customer.accountId, customerName: name, phone: customer.phone,
      serviceId: service.serviceId, serviceName: service.name, serviceDuration: service.durationMinutes,
      amountPaise, commissionPaise: split.commissionPaise, shopPaise: split.shopPaise, commissionBps, expiresAt,
    });
    return {
      orderId: order.id, keyId: razorpayKeyId(), amountPaise, currency: "INR",
      businessName: viaShop?.name || barber.name, description: service.name, prefill: { name, contact: customer.phone }, expiresAt: expiresAt.toISOString(),
    };
  } catch (err) {
    await releaseClaimedSeat(slot._id); // nothing was charged: give the seat straight back
    if (err instanceof PaymentError) throw err;
    console.error("Could not start payment:", err instanceof RazorpayError ? `${err.status} ${err.code} ${err.message}` : err);
    throw new PaymentError(502, "GATEWAY_ERROR", "We could not start the payment. Please try again in a moment.");
  }
}

export type ConfirmResult =
  | { kind: "confirmed"; payment: IPayment; bookingNumber: string; booking: { bookingNumber: string; date: string; startTime: string; endTime: string } }
  | { kind: "already"; payment: IPayment }
  | { kind: "refunded"; payment: IPayment; reason: string }
  | { kind: "ignored"; reason: string };

/**
 * The gateway says this order is paid. Safe to call any number of times and from both the customer's browser and the webhook:
 * only the first call creates the booking. If the seat was lost meanwhile (the hold had expired) or the booking cannot be
 * made, the customer is refunded in full instead of being left paid without a booking.
 */
export async function confirmPaid(p: { orderId: string; paymentId: string; amountPaise: number }): Promise<ConfirmResult> {
  const pay = await Payment.findOne({ orderId: p.orderId });
  if (!pay) return { kind: "ignored", reason: "unknown order" };
  if (p.amountPaise !== pay.amountPaise) {
    console.error("Payment amount mismatch, not confirming:", p.orderId, p.amountPaise, pay.amountPaise);
    return { kind: "ignored", reason: "amount mismatch" };
  }

  // One winner: only a CREATED or EXPIRED payment can become PAID, and only once.
  const before = await Payment.findOneAndUpdate({ _id: pay._id, status: { $in: ["CREATED", "EXPIRED"] } }, { $set: { status: "PAID", paymentId: p.paymentId, paidAt: new Date() } }, { returnDocument: "before" });
  if (!before) return { kind: "already", payment: (await Payment.findById(pay._id)) ?? pay };

  const slot = await Slot.findById(pay.slotId).select("barberId date startTime endTime").lean<{ _id: mongoose.Types.ObjectId; barberId: mongoose.Types.ObjectId; date: string; startTime: string; endTime: string } | null>();

  // A hold that already expired gave its seat away: try to take one again.
  if (before.status === "EXPIRED") {
    const reclaimed = slot ? await claimSeat(slot._id, pay.phone, new Date()) : null;
    // No seat was re-taken, so there is none to give back: releasing one here would free somebody else's booking.
    if (!reclaimed) return refundWithoutBooking(pay._id, "Your time was taken while the payment was in progress.", false);
    if (reclaimed.bookingsCount >= reclaimed.capacity) await markSlotFullIfFull(reclaimed._id);
  }
  if (!slot) return refundWithoutBooking(pay._id, "The time slot no longer exists.", false);

  try {
    const shopId = pay.ownerType === "SHOP" ? pay.ownerId : undefined;
    const { booking } = await createConfirmedBooking(slot, pay.customerName, pay.phone, undefined, { viaLink: true, viaShopId: shopId },
      { serviceId: pay.serviceId, name: pay.serviceName, durationMinutes: pay.serviceDuration, price: pay.amountPaise / 100 });
    await Payment.updateOne({ _id: pay._id }, { $set: { bookingId: booking._id } });
    notifyBarber(String(slot.barberId), "BOOKINGS_UPDATED");
    pushToBarberLater(String(slot.barberId), { title: "New booking (paid online)", body: `${pay.customerName} booked ${booking.startTime} on ${booking.date} for ${pay.serviceName}` });
    const fresh = (await Payment.findById(pay._id)) ?? pay;
    return { kind: "confirmed", payment: fresh, bookingNumber: booking.bookingNumber, booking: { bookingNumber: booking.bookingNumber, date: booking.date, startTime: booking.startTime, endTime: booking.endTime } };
  } catch (err) {
    console.error("Paid but could not create the booking; refunding:", p.orderId, err);
    return refundWithoutBooking(pay._id, "We could not complete your booking.");
  }
}

/** Money was taken but there is no booking to give for it: give the seat back (if one is held) and refund everything. */
async function refundWithoutBooking(paymentDocId: unknown, reason: string, releaseSeat = true): Promise<ConfirmResult> {
  const pay = await Payment.findOneAndUpdate({ _id: paymentDocId, refundStatus: { $in: ["NONE", "FAILED"] } }, { $set: { refundStatus: "PENDING", refundReason: reason.slice(0, 120) } }, { returnDocument: "after" });
  if (pay) {
    if (releaseSeat) await releaseClaimedSeat(pay.slotId);
    await executeRefund(pay);
  }
  return { kind: "refunded", payment: (await Payment.findById(paymentDocId)) as IPayment, reason };
}

/** The customer closed the payment window: give the seat back now instead of keeping it for the full hold. Only their own, only unpaid. */
export async function cancelPending(orderId: string, customerAccountId: string): Promise<boolean> {
  const won = await Payment.findOneAndUpdate({ orderId, customerAccountId, status: "CREATED" }, { $set: { status: "EXPIRED" } });
  if (!won) return false;
  await releaseClaimedSeat(won.slotId);
  return true;
}

/** Gives back the seats of payments the customer never completed. Safe to run often and from several places at once. */
export async function expireStale(opts: { slotId?: unknown } = {}): Promise<number> {
  const now = new Date();
  const stale = await Payment.find({ status: "CREATED", expiresAt: { $lt: now }, ...(opts.slotId ? { slotId: opts.slotId } : {}) }).select("_id slotId").limit(200).lean<{ _id: mongoose.Types.ObjectId; slotId: mongoose.Types.ObjectId }[]>();
  let n = 0;
  for (const s of stale) {
    const won = await Payment.findOneAndUpdate({ _id: s._id, status: "CREATED" }, { $set: { status: "EXPIRED" } });
    if (won) { await releaseClaimedSeat(s.slotId); n++; }
  }
  return n;
}

let lastLazySweep = 0;
/**
 * Gives back abandoned payment seats whenever customers look at slots (at most once every 15 s per server). This is what keeps
 * seats from staying blocked on plans that cannot run a job every few minutes; one small indexed query, nothing when there are none.
 */
export async function sweepStaleSoon(): Promise<void> {
  const now = Date.now();
  if (now - lastLazySweep < 15_000) return;
  lastLazySweep = now;
  try { await expireStale(); } catch (err) { console.error("Lazy payment sweep failed:", err); }
}

/**
 * Housekeeping for the cron job: (1) abandoned payments, (2) payments marked PAID whose booking never got made (a crash between the
 * two steps) are refunded, (3) refunds that failed are tried again.
 */
export async function sweepPayments(): Promise<{ expired: number; repaired: number; retriedRefunds: number }> {
  const expired = await expireStale();
  const cutoff = new Date(Date.now() - 2 * 60_000);

  let repaired = 0;
  const orphans = await Payment.find({ status: "PAID", bookingId: { $exists: false }, refundStatus: "NONE", paidAt: { $lt: cutoff } }).select("_id").limit(50).lean<{ _id: mongoose.Types.ObjectId }[]>();
  for (const o of orphans) { await refundWithoutBooking(o._id, "Booking was not completed."); repaired++; }

  let retriedRefunds = 0;
  const failed = await Payment.find({ status: "PAID", refundStatus: "FAILED" }).limit(50);
  for (const f of failed) {
    const locked = await Payment.findOneAndUpdate({ _id: f._id, refundStatus: "FAILED" }, { $set: { refundStatus: "PENDING" } }, { returnDocument: "after" });
    if (locked) { await executeRefund(locked); retriedRefunds++; }
  }
  return { expired, repaired, retriedRefunds };
}

/** Marks a gateway-reported refund as done (webhook). */
export async function markRefundProcessed(paymentId: string, refundId: string, amountPaise: number) {
  await Payment.updateOne({ paymentId }, { $set: { refundStatus: "DONE", refundId, refundedPaise: amountPaise } });
}

/** Does this owner's public page offer online payment? (Cheap: one small lookup.) */
export async function ownerOnlinePay(ownerType: "BARBER" | "SHOP", ownerId: unknown): Promise<boolean> {
  return onlinePaymentsAvailable({ ownerType, ownerId: ownerId as mongoose.Types.ObjectId });
}
