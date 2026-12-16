import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: ["/", "/s/", "/b/", "/explore"], disallow: ["/api/", "/dashboard", "/admin", "/cancel", "/login", "/register", "/explore/account"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
