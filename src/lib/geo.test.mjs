import test from "node:test";
import assert from "node:assert/strict";
import { parseLatLng, coarsen, distanceMetres, formatDistance, toGeoPoint, directionsUrl } from "./geo.ts";

test("accepts real positions, as numbers or strings", () => {
  assert.deepEqual(parseLatLng(23.0225, 72.5714), { lat: 23.0225, lng: 72.5714 });
  assert.deepEqual(parseLatLng("23.0225", "72.5714"), { lat: 23.0225, lng: 72.5714 });
});

test("rejects anything that is not a usable position", () => {
  for (const [a, b] of [[91, 0.5], [-91, 1], [1, 181], [1, -181], [NaN, 1], [1, Infinity], ["", ""], ["abc", "1"], [null, 1], [undefined, undefined], [0, 0], [{}, []]]) {
    assert.equal(parseLatLng(a, b), null, `should reject ${JSON.stringify([a, b])}`);
  }
});

test("rounds a customer's position to about 100 m", () => {
  assert.deepEqual(coarsen({ lat: 23.02251234, lng: 72.57149876 }), { lat: 23.023, lng: 72.571 });
});

test("haversine distance is right to within a few metres", () => {
  assert.equal(Math.round(distanceMetres({ lat: 23, lng: 72 }, { lat: 23, lng: 72 })), 0);
  // One degree of latitude is about 111.2 km.
  const d = distanceMetres({ lat: 23, lng: 72 }, { lat: 24, lng: 72 });
  assert.ok(Math.abs(d - 111_195) < 300, String(d));
  // Ahmedabad to Surat is roughly 230 km as the crow flies.
  const far = distanceMetres({ lat: 23.0225, lng: 72.5714 }, { lat: 21.1702, lng: 72.8311 });
  assert.ok(far > 200_000 && far < 250_000, String(far));
});

test("formats distances for a card", () => {
  assert.equal(formatDistance(0), "10 m");
  assert.equal(formatDistance(347), "350 m");
  assert.equal(formatDistance(1000), "1.0 km");
  assert.equal(formatDistance(1449), "1.4 km");
  assert.equal(formatDistance(12_400), "12 km");
  assert.equal(formatDistance(NaN), "");
  assert.equal(formatDistance(-5), "");
});

test("GeoJSON is longitude first", () => {
  assert.deepEqual(toGeoPoint({ lat: 23.1, lng: 72.5 }), { type: "Point", coordinates: [72.5, 23.1] });
  assert.ok(directionsUrl({ lat: 23.1, lng: 72.5 }).endsWith("destination=23.1,72.5"));
});
