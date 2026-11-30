-- Una ficha puede tener varias unidades del Historial (loteos y
-- desarrollos: cada lote o departamento es una unidad con su dirección
-- exacta). Se reemplaza el índice único por uno común. No toca datos.
DROP INDEX "Unit_listingId_key";
CREATE INDEX "Unit_listingId_idx" ON "Unit"("listingId");