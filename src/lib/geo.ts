/** Small helpers for shop locations. No dependencies, so server routes, pages and tests can all use them. */

export interface LatLng { lat: number; lng: number }

/** A real, usable position: finite numbers inside the Earth's range (and not the "0,0" a failed lookup often gives). */
export function parseLatLng(latRaw: unknown, lngRaw: unknown): LatLng | null {
  const lat = typeof latRaw === "string" && latRaw.trim() !== "" ? Number(latRaw) : latRaw;
  const lng = typeof lngRaw === "string" && lngRaw.trim() !== "" ? Number(lngRaw) : lngRaw;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/**
 * A customer's position rounded to about 100 m, so the exact spot of their phone is never sent to or kept by the
 * server (and so nearby customers share the same cached answer).
 */
export function coarsen(p: LatLng): LatLng {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return { lat: r(p.lat), lng: r(p.lng) };
}

/** Great-circle distance in metres (haversine). */
export function distanceMetres(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "350 m", "1.4 km", "12 km". */
export function formatDistance(metres: number): string {
  if (!Number.isFinite(metres) || metres < 0) return "";
  if (metres < 1000) return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  const km = metres / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** A link that opens the phone's map app with directions to the shop (no map service key needed). */
export function directionsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}

/** The GeoJSON point MongoDB wants: longitude first, then latitude. */
export function toGeoPoint(p: LatLng): { type: "Point"; coordinates: [number, number] } {
  return { type: "Point", coordinates: [p.lng, p.lat] };
}
