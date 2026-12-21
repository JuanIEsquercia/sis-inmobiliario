// Datos para la rendición de cuentas (ver rendicion.ts, que hace las
// cuentas sin tocar la base).
//
// Vista previa: mientras no exista la ficha "Rendir a" (ver
// docs/plan-rendiciones.md, paso 2), se rinde por grupo de contratos y,
// opcionalmente, por titular. Siempre dentro de lo que el usuario
// ADMINISTRA (contractGroupWhere): la rendición es administración.

import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { contractGroupWhere, type ContractGroupScope } from "@/lib/auth";
import { clientLabel } from "@/lib/alquileres";
import type { LiquidacionParaRendir } from "@/lib/rendicion";

export interface FiltroRendicion {
  year: number;
  month: number;
  groupId: number | null;
  /** Vacío: todos los titulares del grupo. */
  ownerIds: number[];
}

export async function getLiquidacionesParaRendir(scope: ContractGroupScope, f: FiltroRendicion): Promise<LiquidacionParaRendir[]> {
  const cartera = contractGroupWhere(scope);
  const finDelMes = new Date(Date.UTC(f.year, f.month, 0, 23, 59, 59));
  const inicioDelMes = new Date(Date.UTC(f.year, f.month - 1, 1));
  const contratos = await withRetry(() =>
    prisma.contract.findMany({
      where: {
        ...(cartera ?? {}),
        isAdministered: true,
        status: { not: "ANULADO" },
        ...(f.groupId !== null ? { groupId: f.groupId } : {}),
        ...(f.ownerIds.length > 0 ? { ownerId: { in: f.ownerIds } } : {}),
        // Los que tienen liquidación del período, o los que estaban
        // vigentes ese mes aunque no la tengan (salen como "sin
        // liquidación", para que no pase desapercibido).
        OR: [
          { payments: { some: { periodYear: f.year, periodMonth: f.month } } },
          { status: "ACTIVO", startDate: { lte: finDelMes }, endDate: { gte: inicioDelMes } },
        ],
      },
      select: {
        id: true,
        currency: true,
        managementFeePercent: true,
        unit: { select: { propertyCode: true, address: true } },
        owner: { select: { firstName: true, lastName: true } },
        tenant: { select: { firstName: true, lastName: true } },
        payments: {
          where: { periodYear: f.year, periodMonth: f.month },
          select: {
            id: true,
            status: true,
            currency: true,
            saldadaPreSistema: true,
            ownerPaidAt: true,
            items: { select: { amount: true, concept: { select: { name: true, isSystem: true } } } },
            partialPayments: { select: { amount: true, receivedBy: true } },
            cashMovement: { select: { id: true } },
          },
        },
      },
    })
  );

  return contratos.map((c) => {
    const p = c.payments[0];
    return {
      contractId: c.id,
      paymentId: p?.id ?? null,
      unidad: c.unit.propertyCode,
      direccion: c.unit.address,
      inquilino: clientLabel(c.tenant),
      titular: clientLabel(c.owner),
      feePercent: Number(c.managementFeePercent ?? 0),
      currency: p?.currency ?? c.currency,
      status: p?.status ?? null,
      saldadaPreSistema: p?.saldadaPreSistema ?? false,
      items: (p?.items ?? []).map((i) => ({
        concepto: i.concept.name,
        monto: i.amount === null ? null : Number(i.amount),
        esAlquiler: i.concept.isSystem,
      })),
      cobros: (p?.partialPayments ?? []).map((x) => ({ monto: Number(x.amount), recibio: x.receivedBy })),
      comisionCobrada: !!p?.cashMovement,
      giradoAlPropietario: !!p?.ownerPaidAt,
    };
  });
}

// Opciones de los filtros: los grupos que el usuario administra y los
// titulares de esos contratos.
export async function getOpcionesRendicion(scope: ContractGroupScope, groupId: number | null) {
  const cartera = contractGroupWhere(scope);
  const [grupos, titulares] = await Promise.all([
    withRetry(() =>
      prisma.contractGroup.findMany({
        where: scope === "all" ? undefined : { id: { in: scope.groupIds } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    ),
    withRetry(() =>
      prisma.client.findMany({
        where: {
          contractsAsOwner: {
            some: { ...(cartera ?? {}), isAdministered: true, ...(groupId !== null ? { groupId } : {}) },
          },
        },
        select: { id: true, firstName: true, lastName: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      })
    ),
  ]);
  return { grupos, titulares };
}
