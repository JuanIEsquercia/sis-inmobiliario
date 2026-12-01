-- Métricas del sitio (docs/plan-metricas.md): eventos anónimos del sitio
-- público. Tabla nueva; no toca ninguna existente.

-- CreateEnum
CREATE TYPE "SiteEventType" AS ENUM ('VISITA', 'BUSQUEDA', 'VISTA_FICHA', 'CLIC_WHATSAPP', 'COMPARTIR', 'CONTACTO');

-- CreateTable
CREATE TABLE "SiteEvent" (
    "id" BIGSERIAL NOT NULL,
    "type" "SiteEventType" NOT NULL,
    "listingId" INTEGER,
    "filters" JSONB,
    "resultsCount" INTEGER,
    "path" VARCHAR(300) NOT NULL,
    "origin" VARCHAR(30) NOT NULL,
    "referrerHost" VARCHAR(200),
    "device" VARCHAR(10) NOT NULL,
    "os" VARCHAR(10),
    "visitId" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteEvent_type_createdAt_idx" ON "SiteEvent"("type", "createdAt");

-- CreateIndex
CREATE INDEX "SiteEvent_listingId_createdAt_idx" ON "SiteEvent"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteEvent_visitId_idx" ON "SiteEvent"("visitId");

-- AddForeignKey
ALTER TABLE "SiteEvent" ADD CONSTRAINT "SiteEvent_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Igual que el resto de las tablas: RLS sin políticas cierra el acceso
-- por la API pública de Supabase; la app entra solo por Prisma.
ALTER TABLE "SiteEvent" ENABLE ROW LEVEL SECURITY;
