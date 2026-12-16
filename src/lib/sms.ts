/**
 * Sends the login code by SMS.
 *
 * SMS_PROVIDER=msg91   needs MSG91_AUTH_KEY and MSG91_TEMPLATE_ID (a DLT-approved OTP template; India requires this registration).
 * SMS_PROVIDER=console prints the code in the server log. Never allowed in production: a code in a log is not a login.
 *
 * The MSG91 call below follows their v5 OTP API, which could not be tried against a real account from here. Check the
 * request once with a real test number before launch (see ANDROID_AND_MARKETPLACE.md, "Before going live").
 */
export class SmsError extends Error {}

export async function sendOtpSms(mobile10: string, code: string): Promise<void> {
  const provider = (process.env.SMS_PROVIDER || "").toLowerCase();

  if (provider === "console") {
    if (process.env.NODE_ENV === "production") throw new SmsError("SMS_PROVIDER=console is not allowed in production.");
    console.info(`[sms:console] login code for ${mobile10}: ${code}`);
    return;
  }

  if (provider === "msg91") {
    const authkey = process.env.MSG91_AUTH_KEY;
    const templateId = process.env.MSG91_TEMPLATE_ID;
    if (!authkey || !templateId) throw new SmsError("MSG91_AUTH_KEY / MSG91_TEMPLATE_ID are not set.");
    const url = new URL("https://control.msg91.com/api/v5/otp");
    url.searchParams.set("template_id", templateId);
    url.searchParams.set("mobile", `91${mobile10}`);
    url.searchParams.set("otp", code);
    const res = await fetch(url, { method: "POST", headers: { authkey, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(8_000) });
    const body = (await res.json().catch(() => null)) as { type?: string; message?: string } | null;
    if (!res.ok || body?.type === "error") throw new SmsError(`MSG91 refused the message: ${body?.message || res.status}`);
    return;
  }

  throw new SmsError("No SMS provider is configured (set SMS_PROVIDER).");
}

export const smsConfigured = () => ["msg91", "console"].includes((process.env.SMS_PROVIDER || "").toLowerCase()) && !(process.env.SMS_PROVIDER === "console" && process.env.NODE_ENV === "production");
