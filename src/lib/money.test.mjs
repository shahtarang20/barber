import test from "node:test";
import assert from "node:assert/strict";
import { rupeesToPaise, splitPayment, formatRupees } from "./money.ts";

test("the example from the brief: ₹500 at 3% gives ₹15 to us and ₹485 to the shop", () => {
  const s = splitPayment(50_000, { commissionBps: 300 });
  assert.deepEqual(s, { totalPaise: 50_000, commissionPaise: 1_500, shopPaise: 48_500, platformPaise: 1_500 });
  assert.equal(formatRupees(s.commissionPaise), "₹15");
  assert.equal(formatRupees(s.shopPaise), "₹485");
});

test("the two shares always add up to exactly what the customer paid", () => {
  for (let paise = 100; paise <= 250_000; paise += 137) {
    for (const bps of [0, 100, 250, 300, 333, 1000, 5000]) {
      for (const feeBorneBy of ["platform", "shop"]) {
        const s = splitPayment(paise, { commissionBps: bps, feeBorneBy });
        assert.equal(s.shopPaise + s.platformPaise, paise);
        assert.ok(Number.isInteger(s.shopPaise) && Number.isInteger(s.commissionPaise));
        assert.ok(s.shopPaise >= 0 && s.shopPaise <= paise);
        assert.ok(s.commissionPaise >= 0 && s.commissionPaise <= paise);
      }
    }
  }
});

test("odd amounts round to the nearest paisa, never lose or invent one", () => {
  // 3% of ₹199.99 = 599.97 paise -> 600
  const s = splitPayment(19_999, { commissionBps: 300 });
  assert.equal(s.commissionPaise, 600);
  assert.equal(s.shopPaise, 19_399);
  assert.equal(splitPayment(100, { commissionBps: 300 }).commissionPaise, 3); // ₹1 -> 3 paise
});

test("when the shop bears the gateway fee it is taken from the shop's share, not added on top", () => {
  const s = splitPayment(50_000, { commissionBps: 300, feeBorneBy: "shop", gatewayFeeBps: 236 });
  assert.equal(s.commissionPaise, 1_500);
  assert.equal(s.shopPaise, 50_000 - 1_500 - 1_180);
  assert.equal(s.platformPaise, 2_680);
});

test("rejects nonsense instead of guessing", () => {
  for (const total of [0, -5, 1.5, NaN, Infinity]) assert.throws(() => splitPayment(total, { commissionBps: 300 }), RangeError);
  for (const bps of [-1, 5001, 2.5, NaN]) assert.throws(() => splitPayment(1000, { commissionBps: bps }), RangeError);
});

test("rupee prices become whole paise; unpayable ones are refused", () => {
  assert.equal(rupeesToPaise(500), 50_000);
  assert.equal(rupeesToPaise(199.99), 19_999);
  assert.equal(rupeesToPaise(0.1 + 0.2), null); // 30 paise is below the ₹1 minimum
  assert.equal(rupeesToPaise(1.1 * 3), 330);
  for (const bad of [0, -10, 0.5, NaN, Infinity, "500", null, undefined, 600_000]) assert.equal(rupeesToPaise(bad), null, String(bad));
});
