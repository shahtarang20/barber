import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { rateLimit } from "@/lib/rateLimit";
import { Booking } from "@/models/Booking";
import { Customer } from "@/models/Customer";
import { cancelBookingAndFreeSlot } from "@/lib/cancelBooking";
import { minutesUntilSlot } from "@/lib/istTime";
import { notifyBarber } from "@/lib/realtime";
import { pushToBarberLater } from "@/lib/push";
import { CANCEL_CUTOFF_MINUTES } from "@/lib/cancelRules";

const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });

/** A logged-in customer cancels one of their own bookings (the phone on the booking must be the verified phone). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await getCustomerSession();
    if (!s) return fail("Please log in.", 401);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return fail("Booking not found.", 404);
    if (!(await rateLimit(`customer-cancel:${s.accountId}`, 20, 60_000))) return fail("Too many attempts. Please try again in a minute.", 429);

    await connectToDatabase();
    const booking = await Booking.findById(id);
    const customer = booking ? await Customer.findById(booking.customerId).select("name phone") : null;
    // Same answer for "no such booking" and "someone else's": it must not be possible to probe other people's bookings.
    if (!booking || !customer || customer.phone !== s.phone) return fail("Booking not found.", 404);

    if (booking.status !== "CONFIRMED") return fail(`This booking is already ${String(booking.status).toLowerCase().replace("_", " ")}.`);
    if (minutesUntilSlot(booking.date, booking.startTime) < CANCEL_CUTOFF_MINUTES) return fail(`Too late to cancel online: it starts in under ${CANCEL_CUTOFF_MINUTES} minutes. Please contact the shop.`);

    const cancelled = await cancelBookingAndFreeSlot(String(booking._id));
    if (!cancelled) return fail("This booking was already changed.", 409);

    notifyBarber(String(booking.barberId), "BOOKING_CANCELLED_BY_CUSTOMER", { name: customer.name, phone: customer.phone, time: cancelled.slotTime, waitlistCustomers: cancelled.waitlist, holdMinutes: cancelled.holdMinutes });
    pushToBarberLater(String(booking.barberId), { title: "Booking cancelled", body: `${customer.name} cancelled ${cancelled.slotTime}${cancelled.waitlist.length ? " — people are on the waitlist" : ""}` });
    return NextResponse.json({ success: true, data: { message: "Your booking has been cancelled." } });
  } catch (error) {
    console.error("Customer cancel error:", error);
    return fail("Internal server error", 500);
  }
}
