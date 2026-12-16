import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_SECONDS = 30;

/** An Indian mobile number as 10 digits starting 6-9, or null. */
export function mobileOrNull(normalized: string): string | null {
  return /^[6-9]\d{9}$/.test(normalized) ? normalized : null;
}

/** A random 6-digit code from a cryptographic source (never Math.random). Leading zeros are kept. */
export function generateOtp(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");
}

/** Keyed hash, tied to the phone, so a leaked database cannot be turned back into codes and a code is useless for another number. */
export function hashOtp(phone: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`otp:${phone}:${code}`).digest("hex");
}

export function otpMatches(phone: string, code: string, storedHash: string, secret: string): boolean {
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) return false;
  const a = Buffer.from(hashOtp(phone, code, secret), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
