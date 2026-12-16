import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/mongodb";
import { sweepPayments } from "@/lib/payments";

export const maxDuration = 60;

/** Every few minutes: give back seats of abandoned payments, refund paid-but-unbooked ones, retry failed refunds. Protected by CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ success: false, error: { message: "Unauthorized" } }, { status: 401 });
  try {
    await connectToDatabase();
    return NextResponse.json({ success: true, data: await sweepPayments() });
  } catch (err) {
    console.error("Payments cron error:", err);
    return NextResponse.json({ success: false, error: { message: "Internal server error" } }, { status: 500 });
  }
}
