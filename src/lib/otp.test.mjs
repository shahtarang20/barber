import test from "node:test";
import assert from "node:assert/strict";
import { generateOtp, hashOtp, otpMatches, mobileOrNull } from "./otp.ts";

test("codes are 6 digits and vary", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const c = generateOtp(); assert.match(c, /^\d{6}$/); seen.add(c); }
  assert.ok(seen.size > 150);
});

test("a code matches only for its own phone and secret", () => {
  const h = hashOtp("9876543210", "012345", "s1");
  assert.ok(otpMatches("9876543210", "012345", h, "s1"));
  assert.ok(!otpMatches("9876543210", "012346", h, "s1"));
  assert.ok(!otpMatches("9876543211", "012345", h, "s1"));
  assert.ok(!otpMatches("9876543210", "012345", h, "s2"));
});

test("malformed guesses never match and never throw", () => {
  const h = hashOtp("9876543210", "123456", "s");
  for (const bad of ["", "12345", "1234567", "abcdef", "12 456", "١٢٣٤٥٦", "123456\n"]) assert.ok(!otpMatches("9876543210", bad, h, "s"), bad);
  assert.ok(!otpMatches("9876543210", "123456", "zz", "s")); // damaged stored hash
});

test("only real Indian mobile numbers pass", () => {
  assert.equal(mobileOrNull("9876543210"), "9876543210");
  for (const bad of ["", "1234567890", "5876543210", "987654321", "98765432101", "98765abcde"]) assert.equal(mobileOrNull(bad), null, bad);
});
