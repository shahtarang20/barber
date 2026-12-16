import test from "node:test";
import assert from "node:assert/strict";
import { parseAndroidApps } from "./assetLinks.ts";

const FP1 = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, "0").toUpperCase()).join(":");
const FP2 = Array.from({ length: 32 }, (_, i) => ((i * 11 + 3) % 256).toString(16).padStart(2, "0").toUpperCase()).join(":");

test("two apps, one with two fingerprints", () => {
  const r = parseAndroidApps(`com.acme.barber=${FP1};com.acme.book=${FP1.toLowerCase()},${FP2}`);
  assert.equal(r.length, 2);
  assert.equal(r[0].target.package_name, "com.acme.barber");
  assert.deepEqual(r[1].target.sha256_cert_fingerprints, [FP1, FP2]);
  assert.deepEqual(r[0].relation, ["delegate_permission/common.handle_all_urls"]);
});

test("empty or broken settings give an empty list, never an error", () => {
  for (const bad of [undefined, "", ";;", "nopackage", "com.acme=", "com.acme=ZZ:11", "1bad.pkg=" + FP1, "single=" + FP1]) assert.deepEqual(parseAndroidApps(bad), [], String(bad));
});

test("a good app next to a broken one still works", () => {
  assert.equal(parseAndroidApps(`bad=1;com.acme.ok=${FP1}`).length, 1);
});
