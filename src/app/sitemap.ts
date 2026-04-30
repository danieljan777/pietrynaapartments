import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://vh15563.vh.net.pl/pietrynaapartments-next";
  const pages = ["", "/apartament-1", "/apartament-2", "/oferta", "/o-nas", "/kontakt"];
  const lastModified = new Date();
  return pages.map((p) => ({
    url: `${base}${p}`,
    lastModified,
    changeFrequency: "monthly" as const,
    priority: p === "" ? 1.0 : 0.8,
  }));
}
