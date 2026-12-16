import { NextResponse } from "next/server";
import { parseAndroidApps } from "@/lib/assetLinks";

// Read per request so adding an app's fingerprint needs only an environment change and a redeploy.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(parseAndroidApps(process.env.ANDROID_APPS), {
    headers: { "Cache-Control": "public, max-age=300", "Content-Type": "application/json; charset=utf-8" },
  });
}
