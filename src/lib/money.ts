/**
 * Money maths for the customer app. Everything is in PAISE (whole numbers); rupees only appear at the edges.
 * Floating-point rupees are never added or compared anywhere in the payment code.
 */

/** A catalogue price in rupees as whole paise, or null when it is not a payable amount. */
export function rupeesToPaise(rupees: unknown): number | null {
  if (typeof rupees !== "number" || !Number.isFinite(rupees) || rupees <= 0) return null;
  const paise = Math.round(rupees * 100);
  return paise >= 100 && paise <= 50_000_000 ? paise : null; // ₹1 to ₹5,00,000
}

export const paiseToRupees = (paise: number) => paise / 100;

/** "₹485" / "₹485.50". */
export function formatRupees(paise: number): string {
  const r = paise / 100;
  return `₹${Number.isInteger(r) ? r : r.toFixed(2)}`;
}

export interface SplitOptions {
  /** Platform commission in basis points: 300 = 3%. */
  commissionBps: number;
  /** Who bears the payment gateway's own fee. "platform" (default): the shop gets price minus commission. "shop": the shop also covers the estimated fee. */
  feeBorneBy?: "platform" | "shop";
  /** Gateway fee incl. GST in basis points (Razorpay: 2% + 18% GST on that = about 236). Only used when feeBorneBy = "shop". */
  gatewayFeeBps?: number;
}

export interface Split {
  totalPaise: number;
  /** The platform's commission. */
  commissionPaise: number;
  /** What is transferred to the shop's linked account. */
  shopPaise: number;
  /** What the platform keeps from the payment before the gateway's own fee (= commission, plus the fee estimate when the shop bears it). */
  platformPaise: number;
}

/**
 * Splits one payment. Guarantees shopPaise + platformPaise === totalPaise and 0 <= shopPaise <= totalPaise.
 * Example: ₹500 at 3% -> commission ₹15, shop ₹485.
 */
export function splitPayment(totalPaise: number, opts: SplitOptions): Split {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) throw new RangeError("totalPaise must be a positive whole number");
  const bps = opts.commissionBps;
  if (!Number.isInteger(bps) || bps < 0 || bps > 5000) throw new RangeError("commissionBps must be a whole number from 0 to 5000");
  const commissionPaise = Math.round((totalPaise * bps) / 10_000);
  let shopPaise = totalPaise - commissionPaise;
  if (opts.feeBorneBy === "shop") {
    const feeBps = opts.gatewayFeeBps ?? 236;
    shopPaise -= Math.round((totalPaise * feeBps) / 10_000);
  }
  shopPaise = Math.min(totalPaise, Math.max(0, shopPaise));
  return { totalPaise, commissionPaise, shopPaise, platformPaise: totalPaise - shopPaise };
}
