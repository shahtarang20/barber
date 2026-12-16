import { NextResponse } from "next/server";
import { z } from "zod";
import connectToDatabase from "@/lib/mongodb";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { normalizePhone } from "@/lib/phone";
import { OtpChallenge } from "@/models/OtpChallenge";
import { OTP_RESEND_SECONDS, OTP_TTL_MS, generateOtp, hashOtp, mobileOrNull } from "@/lib/otp";
import { SmsError, sendOtpSms, smsConfigured } from "@/lib/sms";

const fail = (message: string, status = 400, extra?: Record<string, unknown>) => NextResponse.json({ success: false, error: { message, ...extra } }, { status });
const schema = z.object({ phone: z.string().min(10).max(20) });

/** Texts a 6-digit login code. Every limit below exists because each SMS costs money and can be used to harass a stranger. */
export async function POST(req: Request) {
  try {
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    const phone = parsed.success ? mobileOrNull(normalizePhone(parsed.data.phone)) : null;
    if (!phone) return fail("Please enter a valid 10-digit mobile number.");

    if (!smsConfigured()) return fail("Login by code is not available right now. Please try again later.", 503);

    // Redis-backed counters: they must hold across servers, or an attacker just spreads requests over instances.
    if (!(await rateLimit(`otp-send-ip:${getClientIp(req)}`, 20, 60 * 60_000))) return fail("Too many requests from your network. Please try again later.", 429);
    if (!(await rateLimit(`otp-send-phone:${phone}`, 5, 10 * 60_000))) return fail("Too many codes sent to this number. Please wait a few minutes.", 429);
    if (!(await rateLimit(`otp-send-day:${phone}`, 12, 24 * 60 * 60_000))) return fail("Too many codes sent to this number today. Please try again tomorrow.", 429);

    await connectToDatabase();
    const now = new Date();
    const recent = await OtpChallenge.findOne({ phone }).select("sentAt").lean<{ sentAt: Date } | null>();
    if (recent) {
      const wait = OTP_RESEND_SECONDS - Math.floor((now.getTime() - recent.sentAt.getTime()) / 1000);
      if (wait > 0) return fail(`Please wait ${wait} seconds before asking for another code.`, 429, { retryAfter: wait });
    }

    const secret = process.env.AUTH_SECRET as string;
    const code = generateOtp();
    await OtpChallenge.findOneAndUpdate(
      { phone },
      { $set: { codeHash: hashOtp(phone, code, secret), expiresAt: new Date(now.getTime() + OTP_TTL_MS), attempts: 0, sentAt: now } },
      { upsert: true }
    );
    try {
      await sendOtpSms(phone, code);
    } catch (err) {
      // No code was delivered, so do not leave a live one behind or count the wait against the customer.
      await OtpChallenge.deleteOne({ phone });
      console.error("OTP SMS failed:", err instanceof SmsError ? err.message : err);
      return fail("We could not send the code. Please try again in a moment.", 502);
    }
    return NextResponse.json({ success: true, data: { resendIn: OTP_RESEND_SECONDS, expiresInMinutes: OTP_TTL_MS / 60_000 } });
  } catch (error) {
    console.error("OTP send error:", error);
    return fail("Internal server error", 500);
  }
}
