import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import connectToDatabase from "@/lib/mongodb";
import { CustomerAccount } from "@/models/CustomerAccount";

export const CUSTOMER_COOKIE = "cust_token";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET environment variable is required but not set.");
  return s;
}

interface CustomerToken { typ: "customer"; sub: string; phone: string; v: number }

export function signCustomerToken(account: { id: string; phone: string; tokenVersion: number }): string {
  const payload: CustomerToken = { typ: "customer", sub: account.id, phone: account.phone, v: account.tokenVersion || 0 };
  return jwt.sign(payload, secret(), { expiresIn: MAX_AGE_SECONDS, audience: "customer" });
}

export async function setCustomerCookie(token: string) {
  (await cookies()).set(CUSTOMER_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE_SECONDS });
}

export async function clearCustomerCookie() {
  (await cookies()).delete(CUSTOMER_COOKIE);
}

export interface CustomerSession { accountId: string; phone: string; name: string }

/** The signed-in customer, or null. Re-checks the account on every call so "log out" really ends the session. */
export async function getCustomerSession(): Promise<CustomerSession | null> {
  const token = (await cookies()).get(CUSTOMER_COOKIE)?.value;
  if (!token) return null;
  let p: CustomerToken;
  try {
    p = jwt.verify(token, secret(), { audience: "customer" }) as CustomerToken;
  } catch {
    return null;
  }
  if (p.typ !== "customer" || !p.sub) return null;
  await connectToDatabase();
  const acc = await CustomerAccount.findById(p.sub).select("phone name tokenVersion").lean<{ phone: string; name: string; tokenVersion?: number } | null>();
  if (!acc || (acc.tokenVersion || 0) !== (p.v || 0)) return null;
  return { accountId: p.sub, phone: acc.phone, name: acc.name || "" };
}
