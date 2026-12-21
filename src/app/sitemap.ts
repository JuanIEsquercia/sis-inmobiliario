import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { LISTING_ORDER } from "@/lib/listings";
import { SITE_URL } from "@/lib/seo";

// Se regenera cada hora (y al editar una propiedad o correr el sync):
// sin revalidate, Next lo armaba en el build y quedaba congelado hasta
// el próximo deploy, aunque el catálogo cambia todos los días.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listings = await withRetry(() =>
    prisma.listing.findMany({
      where: { isActive: true },
      select: { code: true, sourceUpdatedAt: true },
      orderBy: LISTING_ORDER,
    })
  );

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/propiedades`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/equipo`, changeFrequency: "monthly", priority: 0.5 },
  ];

  // Se publican solo las que tienen código: la URL va por ahí, así que
  // una sin código no tendría dirección estable que ofrecerle a Google.
  const listingRoutes: MetadataRoute.Sitemap = listings
    .filter((listing) => listing.code)
    .map((listing) => ({
      url: `${SITE_URL}/propiedades/${listing.code}`,
      lastModified: listing.sourceUpdatedAt ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));

  return [...staticRoutes, ...listingRoutes];
}
