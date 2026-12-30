-- Domicilio opcional del cliente (texto libre). Solo agrega una columna
-- que admite NULL: no toca datos existentes.
ALTER TABLE "Client" ADD COLUMN "address" TEXT;
