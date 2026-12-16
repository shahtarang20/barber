import { NextResponse } from "next/server";
import connectToDatabase from "@/lib/mongodb";
import { CustomerAccount } from "@/models/CustomerAccount";
import { clearCustomerCookie, getCustomerSession } from "@/lib/customerAuth";

export async function POST() {
  try {
    const s = await getCustomerSession();
    if (s) {
      await connectToDatabase();
      await CustomerAccount.updateOne({ _id: s.accountId }, { $inc: { tokenVersion: 1 } }); // ends the session on every phone
    }
    await clearCustomerCookie();
    return NextResponse.json({ success: true, data: {} });
  } catch (error) {
    console.error("Customer logout error:", error);
    await clearCustomerCookie();
    return NextResponse.json({ success: true, data: {} });
  }
}
