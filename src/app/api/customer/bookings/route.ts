import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectToDatabase from "@/lib/mongodb";
import { getCustomerSession } from "@/lib/customerAuth";
import { Booking } from "@/models/Booking";
import { Customer } from "@/models/Customer";
import { User } from "@/models/User";
import { Shop } from "@/models/Shop";
import { Payment } from "@/models/Payment";
import { minutesUntilSlot, minutesUntilSlotEnd } from "@/lib/istTime";
import { CANCEL_CUTOFF_MINUTES } from "@/lib/cancelRules";

type B = { _id: mongoose.Types.ObjectId; bookingNumber: string; barberId: mongoose.Types.ObjectId; viaShopId?: mongoose.Types.ObjectId; date: string; startTime: string; endTime?: string; status: string; serviceNameSnapshot?: string; servicePriceSnapshot?: number };

/** Every booking made with the logged-in customer's verified phone number, at any shop. */
export async function GET() {
  try {
    const s = await getCustomerSession();
    if (!s) return NextResponse.json({ success: false, error: { message: "Please log in." } }, { status: 401 });
    await connectToDatabase();

    const customerIds = await Customer.find({ phone: s.phone }).select("_id").limit(200).lean<{ _id: mongoose.Types.ObjectId }[]>();
    if (!customerIds.length) return NextResponse.json({ success: true, data: [] }, { headers: { "Cache-Control": "private, no-store" } });

    const bookings = await Booking.find({ customerId: { $in: customerIds.map((c) => c._id) } })
      .select("bookingNumber barberId viaShopId date startTime endTime status serviceNameSnapshot servicePriceSnapshot")
      .sort({ date: -1, startMinutes: -1 })
      .limit(100)
      .lean<B[]>();

    const barberIds = [...new Set(bookings.map((b) => String(b.barberId)))];
    const shopIds = [...new Set(bookings.flatMap((b) => (b.viaShopId ? [String(b.viaShopId)] : [])))];
    const [barbers, shops] = await Promise.all([
      User.find({ _id: { $in: barberIds } }).select("name slug").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string }[]>(),
      shopIds.length ? Shop.find({ _id: { $in: shopIds } }).select("name slug").lean<{ _id: mongoose.Types.ObjectId; name: string; slug: string }[]>() : [],
    ]);
    const paid = await Payment.find({ bookingId: { $in: bookings.map((b) => b._id) }, status: "PAID" }).select("bookingId refundStatus").lean<{ bookingId: mongoose.Types.ObjectId; refundStatus: string }[]>();
    const paidBy = new Map(paid.map((p) => [String(p.bookingId), p.refundStatus]));
    const barberBy = new Map(barbers.map((b) => [String(b._id), b]));
    const shopBy = new Map(shops.map((x) => [String(x._id), x]));

    const data = bookings.map((b) => {
      const shop = b.viaShopId ? shopBy.get(String(b.viaShopId)) : undefined;
      const barber = barberBy.get(String(b.barberId));
      const place = shop ?? barber;
      return {
        id: String(b._id),
        bookingNumber: b.bookingNumber,
        date: b.date,
        time: b.startTime,
        status: b.status,
        service: b.serviceNameSnapshot || "",
        price: typeof b.servicePriceSnapshot === "number" ? b.servicePriceSnapshot : null,
        placeName: shop ? shop.name : barber?.name || "",
        barberName: shop ? barber?.name || "" : "",
        href: place ? `/${shop ? "s" : "b"}/${place.slug}` : "",
        /** null = paid at the shop; otherwise paid online, with the refund state ("NONE" = not refunded). */
        paidOnline: paidBy.has(String(b._id)) ? paidBy.get(String(b._id)) : null,
        /** The appointment is over (a confirmed booking the owner has not marked done yet still belongs under "Past"). */
        isPast: minutesUntilSlotEnd(b.date, b.endTime || b.startTime) < 0,
        canCancel: b.status === "CONFIRMED" && minutesUntilSlot(b.date, b.startTime) >= CANCEL_CUTOFF_MINUTES,
      };
    });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Customer bookings error:", error);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
