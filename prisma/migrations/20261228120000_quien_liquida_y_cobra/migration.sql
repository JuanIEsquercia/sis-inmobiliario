-- Métricas del equipo: quién envía cada liquidación, quién registra cada
-- cobro de alquiler y quién registra el pago al propietario. Solo agrega
-- columnas opcionales (null en todo lo anterior), sus índices y sus
-- claves hacia Profile: no modifica ni borra datos existentes.

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "sentById" UUID,
ADD COLUMN "ownerPaidById" UUID;

-- AlterTable
ALTER TABLE "PaymentPartialPayment" ADD COLUMN "createdById" UUID;

-- CreateIndex
CREATE INDEX "Payment_sentById_sentAt_idx" ON "Payment"("sentById", "sentAt");

-- CreateIndex
CREATE INDEX "Payment_ownerPaidById_ownerPaidAt_idx" ON "Payment"("ownerPaidById", "ownerPaidAt");

-- CreateIndex
CREATE INDEX "PaymentPartialPayment_createdById_createdAt_idx" ON "PaymentPartialPayment"("createdById", "createdAt");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_ownerPaidById_fkey" FOREIGN KEY ("ownerPaidById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPartialPayment" ADD CONSTRAINT "PaymentPartialPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
