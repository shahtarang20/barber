/**
 * Digital Asset Links: the file that proves to Android that this website and the Play Store app belong together.
 * Without it the app opens the site with a browser address bar instead of full screen.
 *
 * ANDROID_APPS="com.example.barber=AA:BB:..,CC:DD:..;com.example.barberbook=EE:FF:.."
 *   app packages separated by ";", each package = its SHA-256 certificate fingerprint(s) separated by ",".
 *   Use the fingerprint Google Play shows under "App signing" (and your upload key's too, if you also test that build).
 */
export interface AssetLink {
  relation: string[];
  target: { namespace: "android_app"; package_name: string; sha256_cert_fingerprints: string[] };
}

const PACKAGE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function parseAndroidApps(raw: string | undefined): AssetLink[] {
  if (!raw) return [];
  const out: AssetLink[] = [];
  for (const part of raw.split(";")) {
    const [pkg, prints] = part.split("=");
    const name = pkg?.trim();
    if (!name || !PACKAGE.test(name) || !prints) continue;
    const list = prints.split(",").map((f) => f.trim().toUpperCase()).filter((f) => FINGERPRINT.test(f));
    if (!list.length) continue;
    out.push({ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: name, sha256_cert_fingerprints: [...new Set(list)] } });
  }
  return out;
}
