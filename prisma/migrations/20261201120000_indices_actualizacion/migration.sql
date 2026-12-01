-- Actualizaciones automáticas por ICL / IPC: tabla de valores de índices
-- y columnas de auditoría en Indexation (fecha de vigencia, coeficiente,
-- índices de origen, quién la aplicó). Solo agrega: no modifica ni borra
-- datos existentes.

-- AlterTable
ALTER TABLE "Indexation" ADD COLUMN     "appliedById" UUID,
ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "baseIndexDate" TIMESTAMP(3),
ADD COLUMN     "baseIndexValue" DECIMAL(18,6),
ADD COLUMN     "coefficient" DECIMAL(18,10),
ADD COLUMN     "effectiveDate" TIMESTAMP(3),
ADD COLUMN     "finalIndexDate" TIMESTAMP(3),
ADD COLUMN     "finalIndexValue" DECIMAL(18,6);

-- CreateTable
CREATE TABLE "IndexValue" (
    "id" SERIAL NOT NULL,
    "indexTypeId" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexValue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IndexValue_indexTypeId_date_key" ON "IndexValue"("indexTypeId", "date");

-- AddForeignKey
ALTER TABLE "Indexation" ADD CONSTRAINT "Indexation_appliedById_fkey" FOREIGN KEY ("appliedById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndexValue" ADD CONSTRAINT "IndexValue_indexTypeId_fkey" FOREIGN KEY ("indexTypeId") REFERENCES "IndexType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Igual que el resto de las tablas: RLS sin políticas cierra el acceso
-- por la API pública de Supabase; la app entra solo por Prisma.
ALTER TABLE "IndexValue" ENABLE ROW LEVEL SECURITY;
