"use server";

import { conAviso } from "@/lib/accion";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { buscarUnidadesYFichas } from "@/lib/buscar-unidades";
import {
  requirePermission,
  requireAnyPermission,
  assertPlacementInScope,
  assertPaymentInScope,
  assertSaleInScope,
  assertRentalCommissionInScope,
  assertAppraisalInScope,
  assertInstallmentInScope,
} from "@/lib/auth";
import { resolveClientOptional, resolveUnit } from "@/lib/backoffice-resolvers";
import { uploadAppraisalReport } from "@/lib/supabase/storage";
import { paymentBreakdown } from "@/lib/alquileres";
import {
  calcularReparto,
  crearRentalCommissionEnTx,
  crearCronogramaCobroEnTx,
  validarSumaCuotas,
  type CuotaEntrada,
} from "@/lib/comisiones";
import { getActiveCommissionScheme, toRepartoSchemeInfo } from "@/lib/caja";
import { aCentavos, planAjustePagos } from "@/lib/ajuste-pagos-agentes";
import { diaArgentina } from "@/lib/visit-rules";
import { optionalDecimal, optionalStr, requiredDate, requiredDecimal, requiredMethod, requiredStr } from "@/lib/form-utils";
import {
  Prisma,
  type CommissionSchemeType,
  type CommissionParty,
  type ExpenseType,
  type PaymentMethod,
} from "@/generated/prisma/client";

// Para el botón "Ya lo configuré" en los formularios que quedaron
// esperando el esquema — evita recargar toda la página (y perder lo ya
// tipeado) solo para volver a pedir el esquema recién creado.
export async function refrescarEsquema(type: CommissionSchemeType) {
  await requirePermission("caja.ver");
  const scheme = await getActiveCommissionScheme(type);
  return scheme ? toRepartoSchemeInfo(scheme) : null;
}

export async function buscarUnidadesCaja(query: string) {
  await requireAnyPermission(["caja.ventas.crear", "caja.tasaciones.crear"]);
  return buscarUnidadesYFichas(query);
}

// Igual que buscarClientes (administraciones/actions.ts) pero gateado
// por el permiso de Caja — comprador/vendedor de una Venta no tienen
// por qué requerir "administraciones.crear".
export async function buscarClientesCaja(query: string) {
  await requirePermission("caja.ventas.crear");
  const q = query.trim();
  if (q.length < 2) return [];

  return withRetry(() =>
    prisma.client.findMany({
      where: {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { docId: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, firstName: true, lastName: true, docId: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 8,
    })
  );
}

function installmentIndices(formData: FormData): number[] {
  const indices = new Set<number>();
  for (const key of formData.keys()) {
    const match = key.match(/^installments\.(\d+)\./);
    if (match) indices.add(Number(match[1]));
  }
  return [...indices].sort((a, b) => a - b);
}

const VENTA_PARTIES = ["COMPRADOR", "VENDEDOR"] as const;
const ALQUILER_PARTIES = ["INQUILINO", "PROPIETARIO"] as const;

// Optativo a propósito (ver comentario en CommissionParty) — una cuota
// sin atribución puntual no es un error de carga.
function asCommissionParty(v: string | null, allowed: readonly CommissionParty[]): CommissionParty | null {
  return v && (allowed as readonly string[]).includes(v) ? (v as CommissionParty) : null;
}

export const crearVenta = conAviso(async function crearVenta(formData: FormData) {
  const profile = await requirePermission("caja.ventas.crear");

  const initialPriceAmount = optionalDecimal(formData.get("initialPriceAmount"));
  const saleAmount = optionalDecimal(formData.get("saleAmount"));
  // El total de la comisión SIEMPRE se carga acá, una sola vez y directo
  // — nunca sale de sumar cuotas (eso quedó al revés antes: ver
  // validarSumaCuotas más abajo, que corta en seco si no coinciden).
  const commissionAmount = requiredDecimal(formData.get("commissionAmount"), "Comisión de venta");
  const currency = requiredStr(formData.get("currency"), "Moneda");
  const closedAt = requiredDate(formData.get("closedAt"), "Fecha de cierre");
  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));
  const notes = optionalStr(formData.get("notes"));

  // "De contado" (enCuotas destildado) es, para el cronograma, una sola
  // cuota que además se da por cobrada hoy mismo — mismo mecanismo
  // (CommissionInstallment) que Alquiler, ver crearCronogramaCobroEnTx.
  const enCuotas = formData.get("enCuotas") === "on";
  const cuotas: CuotaEntrada[] = enCuotas
    ? installmentIndices(formData).map((i, idx) => {
        const yaCobrada = formData.get(`installments.${i}.yaCobrada`) === "on";
        return {
          amount: requiredDecimal(formData.get(`installments.${i}.amount`), `Monto cuota ${idx + 1}`),
          dueDate: requiredDate(formData.get(`installments.${i}.dueDate`), `Vencimiento cuota ${idx + 1}`),
          attributedTo: asCommissionParty(optionalStr(formData.get(`installments.${i}.attributedTo`)), VENTA_PARTIES),
          pagareFirmado: formData.get(`installments.${i}.pagareFirmado`) === "on",
          yaCobrada,
          method: yaCobrada ? requiredMethod(formData.get(`installments.${i}.method`), `Medio de cobro cuota ${idx + 1}`) : null,
        };
      })
    : [
        {
          amount: commissionAmount,
          dueDate: closedAt,
          attributedTo: null,
          pagareFirmado: false,
          yaCobrada: true,
          method: requiredMethod(formData.get("method")),
        },
      ];
  if (cuotas.length === 0) {
    throw new Error("Agregá al menos una cuota o destildá el pago en cuotas.");
  }
  validarSumaCuotas(cuotas, commissionAmount);

  const sale = await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const sellerId = await resolveClientOptional(tx, formData, "seller", "Parte vendedora");
      const buyerId = await resolveClientOptional(tx, formData, "buyer", "Comprador");
      const unitId = await resolveUnit(tx, formData);
      const unit = await tx.unit.findUniqueOrThrow({ where: { id: unitId }, select: { propertyCode: true } });

      // El monto se guarda siempre, exista o no un esquema todavía — el
      // reparto es información adicional, no un requisito para cargar
      // la venta. Sin esquema queda "sin repartir" y se completa después.
      const scheme = await tx.commissionScheme.findFirst({ where: { type: "VENTA" }, orderBy: { vigenteDesde: "desc" } });
      const reparto = scheme
        ? calcularReparto(commissionAmount, scheme, {
            vendedorPresente: !!vendedorAgentId,
            captadorPresente: !!captadorAgentId,
          })
        : { reservaAmount: null, agenteFijoAmount: null, vendedorAmount: null, captadorAmount: null, agenciaAmount: null };

      const created = await tx.sale.create({
        data: {
          unitId,
          sellerId,
          buyerId,
          initialPriceAmount,
          saleAmount,
          commissionAmount,
          currency,
          closedAt,
          vendedorAgentId,
          captadorAgentId,
          commissionSchemeId: scheme?.id,
          ...reparto,
          notes,
          createdById: profile.id,
        },
      });

      await crearCronogramaCobroEnTx(tx, {
        source: "VENTA",
        saleId: created.id,
        currency,
        cuotas,
        vendedorAgentId,
        descriptionBase: `Venta — ${unit.propertyCode}`,
        cashMovementSource: "VENTA",
      });

      return created;
    },
    { timeout: 30000, maxWait: 15000 }
    )
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/ventas");
  redirect(`/backoffice/caja/ventas/${sale.id}`);
});

// Marca una cuota de comisión (de Venta o de Alquiler — mismo mecanismo
// para las dos) como cobrada y recién ahí genera su movimiento de caja
// — antes de eso esa plata todavía no entró de verdad a la agencia (ver
// comentario en el modelo CommissionInstallment).
export const marcarCuotaPagada = conAviso(async function marcarCuotaPagada(installmentId: number, formData: FormData) {
  const profile = await requirePermission("caja.ventas.crear");
  // Sin esto el alcance sería solo visual: la lista esconde la venta
  // ajena, pero la acción aceptaba el id igual.
  await assertInstallmentInScope(installmentId, profile);
  const method = requiredMethod(formData.get("method"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const installment = await tx.commissionInstallment.findUniqueOrThrow({
        where: { id: installmentId },
        include: {
          sale: { include: { unit: true } },
          rentalCommission: { include: { contract: { include: { unit: true } } } },
        },
      });
      if (installment.status === "PAGADA") return; // ya procesada, no duplicar el movimiento de caja

      await tx.commissionInstallment.update({
        where: { id: installmentId },
        data: { status: "PAGADA", paidAt: new Date(), method },
      });

      const isVenta = installment.source === "VENTA";
      const propertyCode = isVenta ? installment.sale!.unit.propertyCode : installment.rentalCommission!.contract.unit.propertyCode;
      const descriptionBase = isVenta ? `Venta — ${propertyCode}` : `Comisión de alquiler — ${propertyCode}`;
      const vendedorAgentId = isVenta ? installment.sale!.vendedorAgentId : installment.rentalCommission!.vendedorAgentId;

      await tx.cashMovement.create({
        data: {
          source: isVenta ? "VENTA" : "COMISION_ALQUILER",
          description:
            installment.totalCuotas > 1
              ? `${descriptionBase} (cuota ${installment.numeroCuota}/${installment.totalCuotas})`
              : descriptionBase,
          amount: installment.amount,
          currency: installment.currency,
          method,
          commissionInstallmentId: installment.id,
          vendedorAgentId,
        },
      });
    })
  );

  const installment = await withRetry(() =>
    prisma.commissionInstallment.findUniqueOrThrow({ where: { id: installmentId } })
  );
  if (installment.saleId) {
    revalidatePath(`/backoffice/caja/ventas/${installment.saleId}`);
  } else {
    revalidatePath("/backoffice/caja/comisiones");
  }
  revalidatePath("/backoffice/caja");
});

// Completa comprador/vendedor después del alta — a propósito no son
// obligatorios al cargar la venta (ver resolveClientOptional en
// crearVenta): a veces se sabe el negocio antes de tener los datos
// completos de las partes.
export const actualizarPartesVenta = conAviso(async function actualizarPartesVenta(saleId: number, formData: FormData) {
  const profile = await requirePermission("caja.ventas.crear");
  await assertSaleInScope(saleId, profile);

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const sellerId = await resolveClientOptional(tx, formData, "seller", "Parte vendedora");
      const buyerId = await resolveClientOptional(tx, formData, "buyer", "Comprador");
      await tx.sale.update({ where: { id: saleId }, data: { sellerId, buyerId } });
    })
  );

  revalidatePath(`/backoffice/caja/ventas/${saleId}`);
});

// Corregir/completar la atribución (vendedor y captador) de una
// operación ya cargada — espejo de actualizarAgentesContrato, que ya
// existía para contratos pero no para nada de Caja.
//
// Pasó a ser imprescindible con el alcance por agente: si una operación
// se carga sin agente, o con el equivocado, ese agente NUNCA la va a ver
// y la única salida era borrarla y recargarla (destruyendo sus
// movimientos de caja).
//
// Pide caja.ver_todos a propósito, y no el permiso de crear: quien puede
// editar la atribución decide quién ve qué. Con solo el permiso de crear,
// un agente podría sacarse a sí mismo (perdiendo el acceso para siempre,
// sin poder deshacerlo) o meter a otro en una operación ajena.
export const actualizarAgentesVenta = conAviso(async function actualizarAgentesVenta(saleId: number, formData: FormData) {
  await requirePermission("caja.ver_todos");

  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));

  // El reparto depende de quién está asignado (un rol sin agente lo cumple
  // la inmobiliaria y su % va a agenciaAmount), así que se recalcula con
  // el mismo esquema con el que se cargó la venta. Antes solo cambiaban
  // los agentes y los montos quedaban como estaban: a un captador
  // agregado después le seguía correspondiendo $0.
  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { commissionScheme: true } });
      if (!sale) throw new Error("La venta no existe.");
      const reparto = sale.commissionScheme
        ? calcularReparto(sale.commissionAmount, sale.commissionScheme, {
            vendedorPresente: !!vendedorAgentId,
            captadorPresente: !!captadorAgentId,
          })
        : {};
      await tx.sale.update({ where: { id: saleId }, data: { vendedorAgentId, captadorAgentId, ...reparto } });
    })
  );

  revalidatePath("/backoffice/caja/ventas");
  revalidatePath(`/backoffice/caja/ventas/${saleId}`);
  revalidatePath("/backoffice/agentes", "layout");
});

// Los pagos ya registrados a un agente que se saca no se tocan: quedan a
// su nombre y su saldo queda a favor de la inmobiliaria.
export const actualizarAgentesComisionAlquiler = conAviso(async function actualizarAgentesComisionAlquiler(rentalCommissionId: number, formData: FormData) {
  await requirePermission("caja.ver_todos");

  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));

  // Mismo criterio que actualizarAgentesVenta: el reparto se recalcula
  // con el esquema con el que se cargó la comisión.
  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const commission = await tx.rentalCommission.findUnique({
        where: { id: rentalCommissionId },
        include: { commissionScheme: true },
      });
      if (!commission) throw new Error("La comisión no existe.");
      const reparto = commission.commissionScheme
        ? calcularReparto(commission.amount, commission.commissionScheme, {
            vendedorPresente: !!vendedorAgentId,
            captadorPresente: !!captadorAgentId,
          })
        : {};
      await tx.rentalCommission.update({
        where: { id: rentalCommissionId },
        data: { vendedorAgentId, captadorAgentId, ...reparto },
      });
    })
  );

  revalidatePath("/backoffice/caja/comisiones");
  revalidatePath(`/backoffice/caja/comisiones/${rentalCommissionId}`);
  revalidatePath("/backoffice/agentes", "layout");
});

// Corregir el monto de una comisión de alquiler ya cargada (un error de
// tipeo, o una comisión que se acordó distinta). Antes no había forma
// desde el sistema y se corregía a mano en la base.
//
// - El reparto se recalcula con el MISMO esquema con el que se cargó
//   (está congelado, ver RentalCommission.commissionSchemeId) y con los
//   agentes asignados hoy.
// - Si la comisión ya tiene un cobro registrado (una cuota cobrada o el
//   cobro de una renovación), no se puede cambiar el monto acá: ese
//   ingreso ya está en Caja y habría que corregirlo también.
// - Las cuotas pendientes del cronograma se borran: se armaron para el
//   monto viejo y no suman el nuevo. Hay que volver a cargar el cobro.
// - Los pagos ya registrados a agentes no se tocan solos. Si con el monto
//   nuevo a alguien le queda pagado de más, se puede marcar
//   "ajustarPagos": se reducen sus pagos (del más nuevo al más viejo)
//   hasta lo que le corresponde ahora. Sin marcarlo, el saldo de ese
//   agente queda a favor de la inmobiliaria.
//
// Pide caja.ver_todos, igual que corregir la atribución de agentes.
export const actualizarMontoComisionAlquiler = conAviso(async function actualizarMontoComisionAlquiler(
  rentalCommissionId: number,
  formData: FormData
) {
  await requirePermission("caja.ver_todos");

  const amount = new Prisma.Decimal(requiredDecimal(formData.get("amount"), "Monto de la comisión"));
  if (amount.lessThanOrEqualTo(0)) throw new Error("El monto de la comisión tiene que ser mayor a cero.");
  const ajustarPagos = formData.get("ajustarPagos") === "on";

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const commission = await tx.rentalCommission.findUnique({
        where: { id: rentalCommissionId },
        include: { commissionScheme: true, cashMovement: true, installments: true },
      });
      if (!commission) throw new Error("La comisión no existe.");

      if (commission.cashMovement || commission.installments.some((i) => i.status === "PAGADA")) {
        throw new Error(
          "Esta comisión ya tiene un cobro registrado en Caja, así que el monto no se puede cambiar desde acá."
        );
      }

      const reparto = commission.commissionScheme
        ? calcularReparto(amount, commission.commissionScheme, {
            vendedorPresente: !!commission.vendedorAgentId,
            captadorPresente: !!commission.captadorAgentId,
          })
        : null;

      await tx.commissionInstallment.deleteMany({
        where: { rentalCommissionId, status: { not: "PAGADA" } },
      });
      await tx.rentalCommission.update({
        where: { id: rentalCommissionId },
        data: { amount, ...(reparto ?? {}) },
      });

      if (!ajustarPagos || !reparto) return;

      const pagos = await tx.agentDebtPayment.findMany({
        where: { sourceType: "RENTAL_COMMISSION", sourceId: rentalCommissionId },
        orderBy: [{ paidAt: "desc" }, { id: "desc" }],
      });
      const plan = planAjustePagos(
        pagos.map((p) => ({ id: p.id, role: p.role, centavos: aCentavos(p.amount) })),
        {
          VENDEDOR: aCentavos(reparto.vendedorAmount.toDecimalPlaces(2)),
          CAPTADOR: aCentavos(reparto.captadorAmount.toDecimalPlaces(2)),
          AGENTE_FIJO: aCentavos(reparto.agenteFijoAmount.toDecimalPlaces(2)),
        }
      );
      if (plan.borrar.length) await tx.agentDebtPayment.deleteMany({ where: { id: { in: plan.borrar } } });
      for (const u of plan.actualizar) {
        await tx.agentDebtPayment.update({ where: { id: u.id }, data: { amount: new Prisma.Decimal(u.centavos).div(100) } });
      }
    })
  );

  revalidatePath("/backoffice/caja", "layout");
  revalidatePath("/backoffice/agentes", "layout");
});

// Las tasaciones no tienen captador (ver el modelo Appraisal).
export const actualizarAgenteTasacion = conAviso(async function actualizarAgenteTasacion(appraisalId: number, formData: FormData) {
  await requirePermission("caja.ver_todos");

  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));

  // Mismo reparto que en crearTasacion: con agente, 50/50; sin agente,
  // todo para la inmobiliaria. Antes solo cambiaba el agente y el monto
  // quedaba como estaba (un agente agregado después no cobraba nada).
  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const appraisal = await tx.appraisal.findUnique({ where: { id: appraisalId }, select: { amount: true } });
      if (!appraisal) throw new Error("La tasación no existe.");
      await tx.appraisal.update({
        where: { id: appraisalId },
        data: {
          vendedorAgentId,
          agentSharePercent: vendedorAgentId ? "50" : null,
          agentAmount: vendedorAgentId ? appraisal.amount.div(2).toFixed(2) : null,
        },
      });
    })
  );

  revalidatePath("/backoffice/caja/tasaciones");
  revalidatePath(`/backoffice/caja/tasaciones/${appraisalId}`);
  revalidatePath("/backoffice/agentes", "layout");
});

// Elimina una venta POR COMPLETO, con todo lo vinculado: cuotas de
// comisión, sus cobros ya confirmados (CashMovement, que es plata que
// ya entró a Caja) y lo ya pagado a agentes por esa venta. Para
// corregir una carga errónea — el costo es perder ese historial de
// Caja para siempre, igual que eliminarContratoDefinitivo.
//
// Orden dentro de la transacción: primero los CashMovement que
// referencian las cuotas o la venta (ninguno tiene onDelete Cascade,
// bloquean el borrado), después AgentDebtPayment (sourceId polimórfico,
// sin FK real, no cascadea solo), y recién ahí la venta —
// CommissionInstallment sí cascadea sola al borrar la Sale.
export const eliminarVenta = conAviso(async function eliminarVenta(saleId: number, formData: FormData) {
  const profile = await requirePermission("caja.ventas.crear");
  await assertSaleInScope(saleId, profile);
  const reason = optionalStr(formData.get("reason"));
  // No hay tabla de auditoría todavía — queda al menos en los logs del
  // servidor, ya que de la fila no va a quedar nada.
  console.log(`[eliminarVenta] venta ${saleId} eliminada por ${profile.id}. Motivo: ${reason ?? "(sin motivo)"}`);

  const sale = await withRetry(() =>
    prisma.sale.findUniqueOrThrow({ where: { id: saleId }, select: { unitId: true } })
  );

  await withRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const installments = await tx.commissionInstallment.findMany({
          where: { saleId },
          select: { id: true },
        });
        const installmentIds = installments.map((i) => i.id);
        if (installmentIds.length > 0) {
          await tx.cashMovement.deleteMany({ where: { commissionInstallmentId: { in: installmentIds } } });
        }
        // Camino legado: ventas viejas con su CashMovement directo, sin cuotas.
        await tx.cashMovement.deleteMany({ where: { saleId } });

        await tx.agentDebtPayment.deleteMany({ where: { sourceType: "SALE", sourceId: saleId } });

        // CommissionInstallment cascadea al borrar la Sale (onDelete:
        // Cascade), recién ahora que sus CashMovement ya no existen.
        await tx.sale.delete({ where: { id: saleId } });
      },
      { timeout: 30000, maxWait: 15000 }
    )
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/ventas");
  revalidatePath(`/backoffice/historial/${sale.unitId}`);
  redirect("/backoffice/caja/ventas");
});

export const crearTasacion = conAviso(async function crearTasacion(formData: FormData) {
  const profile = await requirePermission("caja.tasaciones.crear");

  const amount = requiredDecimal(formData.get("amount"), "Monto de tasación");
  const currency = requiredStr(formData.get("currency"), "Moneda");
  const completedAt = requiredDate(formData.get("completedAt"), "Fecha de tasación");
  const notes = optionalStr(formData.get("notes"));

  const hasAgentSplit = formData.get("hasAgentSplit") === "on";
  const vendedorAgentId = hasAgentSplit ? requiredStr(formData.get("agentId"), "Agente") : null;
  const agentSharePercent = hasAgentSplit ? "50" : null;
  const agentAmount = hasAgentSplit ? new Prisma.Decimal(amount).div(2).toFixed(2) : null;

  // Cargar la tasación no la da por cobrada por default — pero a
  // diferencia de antes de la última vuelta, si ya se sabe que se cobró
  // al cierre, se puede confirmar en el mismo paso en vez de forzar un
  // segundo viaje a confirmarCobroTasacion.
  const yaCobrada = formData.get("yaCobrada") === "on";
  const method = yaCobrada ? requiredMethod(formData.get("method")) : null;

  const appraisal = await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const unitId = await resolveUnit(tx, formData);
      const unit = await tx.unit.findUniqueOrThrow({ where: { id: unitId }, select: { propertyCode: true } });

      const created = await tx.appraisal.create({
        data: {
          unitId,
          amount,
          currency,
          completedAt,
          vendedorAgentId,
          agentSharePercent,
          agentAmount,
          notes,
          createdById: profile.id,
        },
      });

      if (yaCobrada) {
        await tx.cashMovement.create({
          data: {
            source: "TASACION",
            description: `Tasación — ${unit.propertyCode}`,
            amount,
            currency,
            method,
            appraisalId: created.id,
            vendedorAgentId,
          },
        });
      }

      return created;
    })
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/tasaciones");
  redirect(`/backoffice/caja/tasaciones/${appraisal.id}`);
});

// Confirma que la inmobiliaria ya tiene en mano el cobro de la
// tasación — evento aparte de haberla hecho/cargado.
export const confirmarCobroTasacion = conAviso(async function confirmarCobroTasacion(appraisalId: number, formData: FormData) {
  const profile = await requirePermission("caja.tasaciones.confirmar");
  await assertAppraisalInScope(appraisalId, profile);

  const method = requiredMethod(formData.get("method"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const appraisal = await tx.appraisal.findUniqueOrThrow({
        where: { id: appraisalId },
        include: { cashMovement: true, unit: true },
      });
      if (appraisal.cashMovement) {
        throw new Error("Ya se confirmó el cobro de esta tasación.");
      }

      await tx.cashMovement.create({
        data: {
          source: "TASACION",
          description: `Tasación — ${appraisal.unit.propertyCode}`,
          amount: appraisal.amount,
          currency: appraisal.currency,
          method,
          appraisalId: appraisal.id,
          vendedorAgentId: appraisal.vendedorAgentId,
        },
      });
    })
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/tasaciones");
  revalidatePath(`/backoffice/caja/tasaciones/${appraisalId}`);
});

// Un solo informe por tasación — volver a subir reemplaza la
// referencia (no queda historial de versiones anteriores).
export const subirInformeTasacion = conAviso(async function subirInformeTasacion(appraisalId: number, formData: FormData) {
  const profile = await requirePermission("caja.tasaciones.crear");
  await assertAppraisalInScope(appraisalId, profile);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Elegí un archivo PDF");

  const { storagePath } = await uploadAppraisalReport(appraisalId, file);

  await withRetry(() =>
    prisma.appraisal.update({
      where: { id: appraisalId },
      data: {
        reportFileName: file.name,
        reportStoragePath: storagePath,
        reportUploadedAt: new Date(),
        reportUploadedById: profile.id,
      },
    })
  );

  revalidatePath(`/backoffice/caja/tasaciones/${appraisalId}`);
});

// Invocada desde la ficha de Contrato (no tiene página propia de alta —
// está atada 1:1 a un contrato existente). El @unique en
// RentalCommission.contractId actúa como guarda contra doble alta.
export const crearComisionAlquiler = conAviso(async function crearComisionAlquiler(contractId: number, formData: FormData) {
  const profile = await requirePermission("caja.comisiones.crear");
  // La comisión es de la colocación: la carga también el vendedor o el
  // captador aunque no administre el contrato.
  await assertPlacementInScope(contractId, profile);

  const amount = requiredDecimal(formData.get("amount"), "Comisión de alquiler");
  const currency = requiredStr(formData.get("currency"), "Moneda");
  const earnedAt = requiredDate(formData.get("earnedAt"), "Fecha");
  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));
  const notes = optionalStr(formData.get("notes"));

  await withRetry(() =>
    prisma.$transaction((tx) =>
      crearRentalCommissionEnTx(tx, {
        contractId,
        amount,
        currency,
        earnedAt,
        vendedorAgentId,
        captadorAgentId,
        notes,
        createdById: profile.id,
      })
    )
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/comisiones");
});

// Confirma que la inmobiliaria ya tiene en mano la comisión de alquiler
// (colocación o renovación) por el camino directo, sin cronograma — hoy
// lo sigue usando exclusivamente Renovación, que todavía no tiene
// esquema de cuotas propio (ver CommissionInstallmentSource, que a
// propósito no incluye RENOVACION). Colocación (origin ALQUILER) usa
// registrarCronogramaAlquiler en su lugar, aunque sea para una sola
// cuota "de contado".
export const confirmarCobroComisionAlquiler = conAviso(async function confirmarCobroComisionAlquiler(rentalCommissionId: number, formData: FormData) {
  const profile = await requirePermission("caja.comisiones.confirmar");
  await assertRentalCommissionInScope(rentalCommissionId, profile);

  const method = requiredMethod(formData.get("method"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const commission = await tx.rentalCommission.findUniqueOrThrow({
        where: { id: rentalCommissionId },
        include: { cashMovement: true },
      });
      if (commission.cashMovement) {
        throw new Error("Ya se confirmó el cobro de esta comisión.");
      }

      await tx.cashMovement.create({
        data: {
          source: commission.origin === "RENOVACION" ? "COMISION_RENOVACION" : "COMISION_ALQUILER",
          description: `${commission.origin === "RENOVACION" ? "Comisión de renovación" : "Comisión de alquiler"} — contrato #${commission.contractId}`,
          amount: commission.amount,
          currency: commission.currency,
          method,
          rentalCommissionId: commission.id,
          vendedorAgentId: commission.vendedorAgentId,
        },
      });
    })
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/comisiones");
});

// Define el cronograma de cobro (cuotas o "de contado") de una comisión
// de alquiler YA cargada — mismo mecanismo que Ventas (ver
// crearCronogramaCobroEnTx). El total NO se vuelve a pedir acá: ya
// quedó fijo en RentalCommission.amount al cargar la comisión, así que
// se lee de la base en vez de confiar en lo que venga del formulario.
export const registrarCronogramaAlquiler = conAviso(async function registrarCronogramaAlquiler(rentalCommissionId: number, formData: FormData) {
  const profile = await requirePermission("caja.comisiones.confirmar");
  await assertRentalCommissionInScope(rentalCommissionId, profile);

  const enCuotas = formData.get("enCuotas") === "on";

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const commission = await tx.rentalCommission.findUniqueOrThrow({
        where: { id: rentalCommissionId },
        include: { cashMovement: true, installments: true, contract: { include: { unit: true } } },
      });
      if (commission.cashMovement) throw new Error("Ya se confirmó el cobro de esta comisión.");
      if (commission.installments.length > 0) throw new Error("Esta comisión ya tiene un cronograma de cobro cargado.");
      // Una renovación no tiene cronograma de cuotas propio
      // (CommissionInstallmentSource solo tiene VENTA y ALQUILER): si
      // entrara por acá, sus cuotas nacerían con source ALQUILER y al
      // cobrarse generarían un CashMovement COMISION_ALQUILER, o sea
      // que la renovación aparecería en Caja como si fuera una
      // colocación. La ficha ya manda las renovaciones por
      // confirmarCobroComisionAlquiler (cobro de una sola vez, que sí
      // marca COMISION_RENOVACION); esto lo deja cerrado también del
      // lado del servidor.
      if (commission.origin === "RENOVACION") {
        throw new Error(
          "Una comisión de renovación se cobra de una sola vez, no en cuotas — usá 'Confirmar cobro'."
        );
      }

      const cuotas: CuotaEntrada[] = enCuotas
        ? installmentIndices(formData).map((i, idx) => {
            const yaCobrada = formData.get(`installments.${i}.yaCobrada`) === "on";
            return {
              amount: requiredDecimal(formData.get(`installments.${i}.amount`), `Monto cuota ${idx + 1}`),
              dueDate: requiredDate(formData.get(`installments.${i}.dueDate`), `Vencimiento cuota ${idx + 1}`),
              attributedTo: asCommissionParty(optionalStr(formData.get(`installments.${i}.attributedTo`)), ALQUILER_PARTIES),
              pagareFirmado: formData.get(`installments.${i}.pagareFirmado`) === "on",
              yaCobrada,
              method: yaCobrada
                ? requiredMethod(formData.get(`installments.${i}.method`), `Medio de cobro cuota ${idx + 1}`)
                : null,
            };
          })
        : [
            {
              amount: commission.amount,
              dueDate: new Date(),
              attributedTo: null,
              pagareFirmado: false,
              yaCobrada: true,
              method: requiredMethod(formData.get("method")),
            },
          ];
      if (cuotas.length === 0) throw new Error("Agregá al menos una cuota o destildá el pago en cuotas.");
      validarSumaCuotas(cuotas, commission.amount);

      await crearCronogramaCobroEnTx(tx, {
        source: "ALQUILER",
        rentalCommissionId: commission.id,
        currency: commission.currency,
        cuotas,
        vendedorAgentId: commission.vendedorAgentId,
        descriptionBase: `Comisión de alquiler — ${commission.contract.unit.propertyCode}`,
        cashMovementSource: "COMISION_ALQUILER",
      });
    })
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/comisiones");
});

// "Editar" el esquema desde el admin siempre inserta una versión nueva
// — nunca actualiza una existente — para que las operaciones ya
// cerradas (que congelan su propio reparto) no se vean afectadas.
// Confirma que la inmobiliaria ya tiene en mano su comisión de
// administración de esta liquidación — separado de que el inquilino
// haya pagado (Payment.status PAGADO), porque muchas veces difiere: el
// inquilino puede transferir directo al propietario, y la comisión se
// cobra en otro momento aparte. Recién acá se genera el CashMovement.
export const confirmarCobroComision = conAviso(async function confirmarCobroComision(paymentId: number, formData: FormData) {
  // Esta es de administración, no de atribución por agente: la
  // liquidación pertenece a un contrato, y los contratos se reparten por
  // cartera. Antes no validaba nada.
  const profile = await requirePermission("caja.administracion.confirmar");
  await assertPaymentInScope(paymentId, profile);

  const method = requiredMethod(formData.get("method"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: {
          items: { include: { concept: true } },
          contract: { include: { unit: true } },
          cashMovement: true,
        },
      });
      if (payment.status !== "PAGADO") {
        throw new Error("Esta liquidación todavía no está totalmente cobrada por el inquilino.");
      }
      if (payment.cashMovement) {
        throw new Error("Ya se confirmó el cobro de esta comisión.");
      }
      if (payment.saldadaPreSistema) {
        throw new Error("Este mes se cobró antes de cargar el contrato en el sistema: no hay comisión que confirmar acá.");
      }

      const { managementFee } = paymentBreakdown(payment.items, payment.contract.managementFeePercent);
      // Antes acá había un `return` pelado, y era un agujero: la acción
      // terminaba bien, no creaba el CashMovement, y la liquidación
      // volvía a aparecer como pendiente. Desde la pantalla se veía
      // como un botón que no responde, sin ningún mensaje, y no había
      // forma de sacarla de la lista nunca más.
      //
      // Ahora la pantalla ya no ofrece el botón cuando no hay comisión
      // (ver getPaymentsPendingFeeConfirmation), así que llegar hasta
      // acá significa una pantalla vieja o un pedido armado a mano: se
      // explica en vez de quedarse callado.
      if (managementFee <= 0) {
        throw new Error(
          "Esta liquidación no genera comisión de administración (el contrato está al 0% o el período no tiene base para calcularla). No hay nada que confirmar."
        );
      }

      await tx.cashMovement.create({
        data: {
          source: "ADMINISTRACION",
          description: `Administración — ${payment.contract.unit.propertyCode} (${payment.periodMonth}/${payment.periodYear})`,
          amount: managementFee,
          currency: payment.currency,
          method,
          paymentId: payment.id,
          vendedorAgentId: payment.contract.vendedorAgentId,
        },
      });
    })
  );

  revalidatePath("/backoffice/caja");
  revalidatePath("/backoffice/caja/administracion");
});

// Catálogo abierto: se crean categorías sobre la marcha (Alquiler
// oficina, Sueldos, Luz...), sin tocar código. "Pagos a agentes" NO es
// una categoría acá — ese gasto ya existe como dato (AgentDebtPayment)
// y se suma aparte en los reportes de Caja.
export const crearCategoriaGasto = conAviso(async function crearCategoriaGasto(formData: FormData) {
  await requirePermission("caja.gastos.crear");

  const name = requiredStr(formData.get("name"), "Nombre de la categoría");
  const type = requiredStr(formData.get("type"), "Tipo") as ExpenseType;
  if (type !== "FIJO" && type !== "VARIABLE") throw new Error("Tipo de gasto inválido");

  await withRetry(() => prisma.expenseCategory.create({ data: { name, type } }));

  revalidatePath("/backoffice/caja/egresos");
});

export const registrarGasto = conAviso(async function registrarGasto(formData: FormData) {
  const profile = await requirePermission("caja.gastos.crear");

  const categoryId = Number(requiredStr(formData.get("categoryId"), "Categoría"));
  const amount = requiredDecimal(formData.get("amount"), "Monto");
  const currency = requiredStr(formData.get("currency"), "Moneda");
  // Sin fecha = hoy en Argentina, a medianoche UTC como cuando se elige
  // en el calendario. Con `new Date()` un gasto cargado el 31 a la noche
  // (ya 1° en UTC) caía en el mes siguiente en Egresos y el Consolidado.
  const occurredAt = optionalStr(formData.get("occurredAt"))
    ? requiredDate(formData.get("occurredAt"), "Fecha")
    : new Date(diaArgentina());
  const methodRaw = optionalStr(formData.get("method"));
  const method = methodRaw === "EFECTIVO" || methodRaw === "TRANSFERENCIA" ? (methodRaw as PaymentMethod) : null;
  const notes = optionalStr(formData.get("notes"));

  await withRetry(() =>
    prisma.expense.create({
      data: { categoryId, amount, currency, occurredAt, method, notes, createdById: profile.id },
    })
  );

  revalidatePath("/backoffice/caja/egresos");
  revalidatePath("/backoffice/caja/consolidado");
});

// El % de corrección es un supuesto de mercado (cuánto suele indexar),
// no una constante de código — editable acá mismo para no depender de
// un cambio de código cada vez que cambie el contexto económico.
export const guardarProjectionSettings = conAviso(async function guardarProjectionSettings(formData: FormData) {
  await requirePermission("caja.proyeccion.configurar");

  const min = requiredDecimal(formData.get("indexationCorrectionMinPercent"), "% mínimo");
  const max = requiredDecimal(formData.get("indexationCorrectionMaxPercent"), "% máximo");
  if (Number(min) < 0 || Number(max) < 0) throw new Error("Los porcentajes no pueden ser negativos.");
  if (Number(min) > Number(max)) throw new Error("El % mínimo no puede ser mayor al máximo.");

  await prisma.projectionSettings.upsert({
    where: { id: 1 },
    create: { id: 1, indexationCorrectionMinPercent: min, indexationCorrectionMaxPercent: max },
    update: { indexationCorrectionMinPercent: min, indexationCorrectionMaxPercent: max },
  });

  revalidatePath("/backoffice/caja/proyeccion");
});
