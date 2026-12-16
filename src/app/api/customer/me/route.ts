import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { CustomerAccount } from "@/models/CustomerAccount";
import { getCustomerSession } from "@/lib/customerAuth";

const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });

export async function GET() {
  try {
    const s = await getCustomerSession();
    if (!s) return fail("Please log in.", 401);
    return NextResponse.json({ success: true, data: { phone: s.phone, name: s.name } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Customer me error:", error);
    return fail("Internal server error", 500);
  }
}

export async function PATCH(req: Request) {
  try {
    const s = await getCustomerSession();
    if (!s) return fail("Please log in.", 401);
    const parsed = z.object({ name: z.string().trim().min(2, "Please enter your name.").max(80) }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    await connectToDatabase();
    await CustomerAccount.updateOne({ _id: s.accountId }, { $set: { name: parsed.data.name } });
    return NextResponse.json({ success: true, data: { phone: s.phone, name: parsed.data.name } });
  } catch (error) {
    console.error("Customer update error:", error);
    return fail("Internal server error", 500);
  }
}
