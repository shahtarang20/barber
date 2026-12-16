import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay.ts";

const hmac = (secret, text) => createHmac("sha256", secret).update(text).digest("hex");

test("a genuine checkout signature passes; any change fails", () => {
  const sig = hmac("key_secret", "order_A|pay_B");
  assert.ok(verifyCheckoutSignature("order_A", "pay_B", sig, "key_secret"));
  assert.ok(!verifyCheckoutSignature("order_A", "pay_C", sig, "key_secret"));
  assert.ok(!verifyCheckoutSignature("order_X", "pay_B", sig, "key_secret"));
  assert.ok(!verifyCheckoutSignature("order_A", "pay_B", sig, "other_secret"));
  assert.ok(!verifyCheckoutSignature("order_A", "pay_B", sig.slice(0, -2) + "00", "key_secret"));
});

test("junk signatures never pass and never throw", () => {
  for (const bad of ["", "zz", "123", "not hex at all", "0".repeat(64), "é".repeat(64)]) {
    assert.ok(!verifyCheckoutSignature("o", "p", bad, "s"), bad);
    assert.ok(!verifyWebhookSignature("{}", bad, "s"), bad);
  }
  assert.ok(!verifyCheckoutSignature("o", "p", hmac("", "o|p"), "")); // an unset secret never validates
  assert.ok(!verifyWebhookSignature("{}", null, "s"));
  assert.ok(!verifyWebhookSignature("{}", hmac("", "{}"), ""));
});

test("webhook signature covers the exact raw body", () => {
  const body = '{"event":"payment.captured","payload":{}}';
  const sig = hmac("whsec", body);
  assert.ok(verifyWebhookSignature(body, sig, "whsec"));
  assert.ok(!verifyWebhookSignature(body + " ", sig, "whsec"));
  assert.ok(!verifyWebhookSignature(body.replace("captured", "failed__"), sig, "whsec"));
});
