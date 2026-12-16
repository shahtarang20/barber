import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { normalizePhone } from "@/lib/phone";
import { OtpChallenge } from "@/models/OtpChallenge";
import { CustomerAccount } from "@/models/CustomerAccount";
import { OTP_MAX_ATTEMPTS, mobileOrNull, otpMatches } from "@/lib/otp";
import { setCustomerCookie, signCustomerToken } from "@/lib/customerAuth";

const fail = (message: string, status = 400) => NextResponse.json({ success: false, error: { message } }, { status });
const schema = z.object({ phone: z.string().min(10).max(20), code: z.string().min(4).max(8), name: z.string().trim().max(80).optional() });

export async function POST(req: Request) {
  try {
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    const phone = parsed.success ? mobileOrNull(normalizePhone(parsed.data.phone)) : null;
    if (!parsed.success || !phone) return fail("Please enter your mobile number and the 6-digit code.");

    if (!(await rateLimit(`otp-verify-ip:${getClientIp(req)}`, 60, 60 * 60_000))) return fail("Too many attempts. Please try again later.", 429);
    if (!(await rateLimit(`otp-verify-phone:${phone}`, 15, 10 * 60_000))) return fail("Too many attempts. Please wait a few minutes.", 429);

    await connectToDatabase();
    // Count the guess BEFORE checking it, in one atomic step: ten parallel guesses cannot beat the five-try limit.
    const challenge = await OtpChallenge.findOneAndUpdate(
      { phone, expiresAt: { $gt: new Date() }, attempts: { $lt: OTP_MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: "before" }
    ).lean<{ _id: unknown; codeHash: string } | null>();
    if (!challenge) return fail("This code has expired or was tried too many times. Please ask for a new one.", 400);

    if (!otpMatches(phone, parsed.data.code.trim(), challenge.codeHash, process.env.AUTH_SECRET as string)) return fail("That code is not right. Please check and try again.");

    await OtpChallenge.deleteOne({ _id: challenge._id }); // a code works once
    const name = parsed.data.name?.trim();
    const account = await CustomerAccount.findOneAndUpdate(
      { phone },
      { $set: { lastLoginAt: new Date() }, $setOnInsert: { phone, name: name || "" } },
      { upsert: true, returnDocument: "after" }
    );
    if (name && !account.name) { account.name = name; await account.save(); }

    await setCustomerCookie(signCustomerToken({ id: String(account._id), phone, tokenVersion: account.tokenVersion || 0 }));
    return NextResponse.json({ success: true, data: { phone, name: account.name || "" } });
  } catch (error) {
    console.error("OTP verify error:", error);
    return fail("Internal server error", 500);
  }
}
