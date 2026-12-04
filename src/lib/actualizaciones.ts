// Lado servidor de las actualizaciones de alquiler: propuestas calculadas
// para la pantalla de Actualizaciones, y la escritura de una
// actualización (o su reversión) dentro de una transacción. El cálculo en
// sí vive en lib/indices.ts (puro, con tests).
//
// Qué liquidaciones toma una actualización con vigencia D (corte del
// cronograma), regla acordada con la inmobiliaria:
//   - las de vencimiento >= D todavía sin cobrar (PENDIENTE / ATRASADO);
//   - las "saldadas antes del sistema" (saldadaPreSistema) de
//     vencimiento >= D: son historia cargada al migrar un contrato que
//     ya estaba vigente, sin plata ni movimiento de caja de por medio,
//     así que corregirles el monto solo deja la historia como fue.
// NO toca las cobradas o enviadas de verdad en el sistema (PAGADO,
// PARCIAL, ENVIADA sin saldadaPreSistema): esas se informan aparte para
// decidir qué hacer, porque ya hay plata o un aviso al inquilino de por
// medio.

import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { Prisma } from "@/generated/prisma/client";
import {
  claveFecha,
  esIndiceAutomatico,
  inicioDelPeriodo,
  proponerAjuste,
  siguienteCorte,
  type PropuestaAjuste,
} from "@/lib/indices";

const ESTADOS_SIN_COBRO = ["PENDIENTE", "ATRASADO"] as const;
const ESTADOS_CON_COBRO = ["PAGADO", "PARCIAL", "ENVIADA"] as const;

// Filtro de las liquidaciones que una actualización con vigencia `desde`
// puede modificar (ver arriba).
function liquidacionesActualizables(contractId: number, desde: Date): Prisma.PaymentWhereInput {
  return {
    contractId,
    dueDate: { gte: desde },
    OR: [{ status: { in: [...ESTADOS_SIN_COBRO] }, saldadaPreSistema: false }, { saldadaPreSistema: true }],
  };
}

// Liquidaciones cobradas/enviadas de verdad desde `desde` — no se tocan,
// se avisan.
export function liquidacionesCobradasDesde(contractId: number, desde: Date): Prisma.PaymentWhereInput {
  return { contractId, dueDate: { gte: desde }, saldadaPreSistema: false, status: { in: [...ESTADOS_CON_COBRO] } };
}

// Pone `monto` en la línea Alquiler de las liquidaciones actualizables y
// recalcula el paidAmount de las saldadas antes del sistema (que se
// guardó como la suma de sus ítems al saldarlas).
async function propagarMontoEnTx(tx: Prisma.TransactionClient, contractId: number, desde: Date, monto: Prisma.Decimal) {
  const alquiler = await tx.concept.findFirstOrThrow({ where: { isSystem: true } });
  const pagos = await tx.payment.findMany({ where: liquidacionesActualizables(contractId, desde), select: { id: true, saldadaPreSistema: true } });
  if (pagos.length === 0) return;

  await tx.paymentItem.updateMany({
    where: { conceptId: alquiler.id, paymentId: { in: pagos.map((p) => p.id) } },
    data: { amount: monto },
  });

  const saldadas = pagos.filter((p) => p.saldadaPreSistema).map((p) => p.id);
  if (saldadas.length > 0) {
    await tx.$executeRaw`
      UPDATE "Payment" p
      SET "paidAmount" = COALESCE((SELECT SUM(i."amount") FROM "PaymentItem" i WHERE i."paymentId" = p."id"), 0),
          "updatedAt" = NOW()
      WHERE p."id" IN (${Prisma.join(saldadas)})
    `;
  }
}

export interface DatosActualizacion {
  newAmount: Prisma.Decimal;
  percentage: Prisma.Decimal | null;
  indexTypeId: number | null;
  notes: string | null;
  appliedById: string;
  automatico?: {
    coefficient: string;
    baseIndexDate: Date;
    baseIndexValue: string;
    finalIndexDate: Date;
    finalIndexValue: string;
  };
}

// Escribe una actualización: historial, monto y próximo corte del
// contrato, y liquidaciones. El corte (vigencia) es el nextIndexationDueAt
// que tenía el contrato — el período que realmente tocaba —, no "ahora":
// así ponerse al día con atraso no corre el cronograma ni pisa períodos
// que no corresponden. Sin cronograma (ajuste manual puntual) el corte sí
// es hoy.
export async function escribirActualizacionEnTx(tx: Prisma.TransactionClient, contractId: number, datos: DatosActualizacion) {
  const contract = await tx.contract.findUniqueOrThrow({ where: { id: contractId } });
  const now = new Date();
  const corte = contract.nextIndexationDueAt ?? now;
  const previousAmount = new Prisma.Decimal(contract.rentAmount);

  await tx.indexation.create({
    data: {
      contractId,
      previousAmount,
      newAmount: datos.newAmount,
      percentage: datos.percentage,
      indexTypeId: datos.indexTypeId,
      notes: datos.notes,
      effectiveDate: corte,
      appliedById: datos.appliedById,
      ...(datos.automatico ? { automatic: true, ...datos.automatico } : {}),
    },
  });

  await tx.contract.update({
    where: { id: contractId },
    data: {
      rentAmount: datos.newAmount,
      lastIndexedAt: now,
      nextIndexationDueAt:
        contract.indexationFrequencyMonths && contract.nextIndexationDueAt
          ? siguienteCorte(contract.startDate, contract.indexationFrequencyMonths, contract.nextIndexationDueAt)
          : null,
    },
  });

  await propagarMontoEnTx(tx, contractId, corte, datos.newAmount);
}

// Deshace la ÚLTIMA actualización de un contrato (para corregir una mal
// cargada). Vuelve el monto, el próximo corte y las mismas liquidaciones
// que tocó al aplicarse. No deja revertir si ya hay liquidaciones
// cobradas o enviadas en el sistema con el monto de esa actualización, ni
// si el monto del contrato cambió después por otra vía.
export async function revertirUltimaActualizacionEnTx(tx: Prisma.TransactionClient, contractId: number) {
  const contract = await tx.contract.findUniqueOrThrow({ where: { id: contractId } });
  const [ultima, anterior] = await tx.indexation.findMany({
    where: { contractId },
    orderBy: { id: "desc" },
    take: 2,
  });
  if (!ultima) throw new Error("Este contrato no tiene actualizaciones para revertir.");
  if (!new Prisma.Decimal(contract.rentAmount).equals(ultima.newAmount)) {
    throw new Error("El alquiler del contrato ya no coincide con el de la última actualización (se modificó después): revisalo a mano.");
  }

  // Las cargadas antes de existir effectiveDate no la tienen: se deduce
  // del cronograma (el corte anterior al próximo vencimiento actual).
  let corte = ultima.effectiveDate;
  if (!corte && contract.indexationFrequencyMonths && contract.nextIndexationDueAt) {
    corte = inicioDelPeriodo(contract.startDate, contract.indexationFrequencyMonths, contract.nextIndexationDueAt);
  }
  if (!corte) throw new Error("No se puede determinar desde qué fecha rigió esta actualización: corregila a mano.");

  const alquiler = await tx.concept.findFirstOrThrow({ where: { isSystem: true } });
  const cobradasConEseMonto = await tx.payment.count({
    where: {
      ...liquidacionesCobradasDesde(contractId, corte),
      items: { some: { conceptId: alquiler.id, amount: ultima.newAmount } },
    },
  });
  if (cobradasConEseMonto > 0) {
    throw new Error(
      `Hay ${cobradasConEseMonto} liquidación(es) ya cobradas o enviadas con el monto de esta actualización: no se puede revertir automáticamente.`
    );
  }

  await tx.indexation.delete({ where: { id: ultima.id } });
  await tx.contract.update({
    where: { id: contractId },
    data: {
      rentAmount: ultima.previousAmount,
      lastIndexedAt: anterior?.appliedAt ?? null,
      nextIndexationDueAt: contract.indexationFrequencyMonths ? corte : contract.nextIndexationDueAt,
    },
  });
  await propagarMontoEnTx(tx, contractId, corte, new Prisma.Decimal(ultima.previousAmount));
}

// Corrige el alquiler INICIAL de un contrato mal cargado. Para que el
// historial quede coherente, primero revierte todas sus actualizaciones,
// de la última a la primera, con los mismos controles del botón
// "Revertir". Después pone el valor nuevo en el contrato y en todas sus
// liquidaciones sin cobrar o saldadas antes del sistema. No reaplica
// nada: las actualizaciones se vuelven a aplicar desde la pantalla de
// Actualizaciones, con confirmación, y así se recalculan sobre la base
// correcta.
//
// No se puede si alguna liquidación ya se cobró o se envió en el sistema:
// ahí ya hay plata o un aviso al inquilino con el monto viejo, y
// corregirlo es un caso a revisar a mano.
export async function corregirAlquilerInicialEnTx(tx: Prisma.TransactionClient, contractId: number, monto: Prisma.Decimal) {
  const desdeSiempre = new Date(0);
  const cobradas = await tx.payment.count({ where: liquidacionesCobradasDesde(contractId, desdeSiempre) });
  if (cobradas > 0) {
    throw new Error(
      `Este contrato ya tiene ${cobradas} liquidación(es) cobradas o enviadas en el sistema: no se puede corregir el alquiler inicial automáticamente.`
    );
  }

  let revertidas = 0;
  while ((await tx.indexation.count({ where: { contractId } })) > 0) {
    await revertirUltimaActualizacionEnTx(tx, contractId);
    revertidas++;
  }

  await tx.contract.update({ where: { id: contractId }, data: { rentAmount: monto } });
  await propagarMontoEnTx(tx, contractId, desdeSiempre, monto);
  return { revertidas };
}

// --- Lectura para la pantalla ------------------------------------------

export async function getEstadoIndices() {
  const tipos = await withRetry(() => prisma.indexType.findMany({ where: { code: { in: ["ICL", "IPC"] } } }));
  return Promise.all(
    tipos.map(async (t) => {
      const ultimo = await withRetry(() =>
        prisma.indexValue.findFirst({ where: { indexTypeId: t.id }, orderBy: { date: "desc" }, select: { date: true, value: true, updatedAt: true } })
      );
      return { codigo: t.code, ultimaFecha: ultimo?.date ?? null, ultimoValor: ultimo?.value.toString() ?? null };
    })
  );
}

interface ContratoParaPropuesta {
  id: number;
  startDate: Date;
  rentAmount: Prisma.Decimal;
  indexationFrequencyMonths: number | null;
  nextIndexationDueAt: Date | null;
  indexTypeId: number | null;
  indexType: { code: string } | null;
}

export interface PropuestaContrato {
  propuesta: PropuestaAjuste;
  // Liquidaciones cobradas/enviadas en el sistema desde la vigencia: la
  // actualización no las va a modificar (se muestran como aviso).
  cobradasSinActualizar: { periodMonth: number; periodYear: number; status: string }[];
}

// Propuesta calculada para cada contrato con ICL/IPC y cronograma. Los
// demás (CAC, sin índice, sin frecuencia) no aparecen: siguen con la
// carga manual por %.
export async function getPropuestas(contratos: ContratoParaPropuesta[]): Promise<Map<number, PropuestaContrato>> {
  const automaticos = contratos.filter(
    (c) => esIndiceAutomatico(c.indexType?.code) && c.indexationFrequencyMonths && c.nextIndexationDueAt && c.indexTypeId
  );
  const resultado = new Map<number, PropuestaContrato>();
  if (automaticos.length === 0) return resultado;

  const indexTypeIds = [...new Set(automaticos.map((c) => c.indexTypeId!))];
  // Rango de fechas que pueden hacer falta: desde 2 meses antes del
  // inicio de período más viejo (IPC) hasta el corte más lejano.
  const inicios = automaticos.map((c) => inicioDelPeriodo(c.startDate, c.indexationFrequencyMonths!, c.nextIndexationDueAt!));
  const min = new Date(Math.min(...inicios.map((d) => d.getTime())));
  min.setUTCMonth(min.getUTCMonth() - 3);
  const max = new Date(Math.max(...automaticos.map((c) => c.nextIndexationDueAt!.getTime())));

  const [valores, cobradas] = await Promise.all([
    withRetry(() =>
      prisma.indexValue.findMany({
        where: { indexTypeId: { in: indexTypeIds }, date: { gte: min, lte: max } },
        select: { indexTypeId: true, date: true, value: true },
      })
    ),
    withRetry(() =>
      prisma.payment.findMany({
        where: {
          OR: automaticos.map((c) => liquidacionesCobradasDesde(c.id, c.nextIndexationDueAt!)),
        },
        select: { contractId: true, periodMonth: true, periodYear: true, status: true },
        orderBy: { dueDate: "asc" },
      })
    ),
  ]);

  const mapa = new Map(valores.map((v) => [`${v.indexTypeId}|${claveFecha(v.date)}`, v.value.toString()]));

  for (const c of automaticos) {
    const propuesta = proponerAjuste({
      codigo: c.indexType!.code as "ICL" | "IPC",
      startDate: c.startDate,
      frecuenciaMeses: c.indexationFrequencyMonths!,
      fechaAjuste: c.nextIndexationDueAt!,
      montoActual: c.rentAmount,
      valorEn: (f) => mapa.get(`${c.indexTypeId}|${claveFecha(f)}`),
    });
    resultado.set(c.id, {
      propuesta,
      cobradasSinActualizar: cobradas
        .filter((p) => p.contractId === c.id)
        .map(({ periodMonth, periodYear, status }) => ({ periodMonth, periodYear, status })),
    });
  }
  return resultado;
}
