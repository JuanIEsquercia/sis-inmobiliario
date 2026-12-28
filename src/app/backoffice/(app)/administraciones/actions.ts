"use server";

import { conAviso } from "@/lib/accion";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import {
  requirePermission,
  requireAnyPermission,
  requireAdmin,
  assertContractInScope,
  assertPaymentInScope,
} from "@/lib/auth";
import type { ActionResult } from "@/app/backoffice/(app)/usuarios/actions";
import {
  addMonths,
  buildPaymentSchedule,
  computeEndDate,
  paymentTotal,
  mesActualArgentina,
  parseMes,
  saldarLiquidacionesEnTx,
  deudasAnterioresDe,
} from "@/lib/alquileres";
import { imputarCobro, motivoNoEnviar, nombrePeriodo } from "@/lib/imputacion";
import { resolveClient, resolveClientOptional, resolveUnit } from "@/lib/backoffice-resolvers";
import { uploadContractDocument, deleteContractDocuments } from "@/lib/supabase/storage";
import { crearRentalCommissionEnTx } from "@/lib/comisiones";
import {
  optionalDecimal,
  optionalInt,
  optionalStr,
  requiredDate,
  requiredDecimal,
  requiredStr,
} from "@/lib/form-utils";
import { Prisma, type DocumentType } from "@/generated/prisma/client";
import {
  corregirAlquilerInicialEnTx,
  escribirActualizacionEnTx,
  revertirUltimaActualizacionEnTx,
} from "@/lib/actualizaciones";
import { actualizarValoresIndices } from "@/lib/indices-fuentes";
import { buscarUnidadesYFichas } from "@/lib/buscar-unidades";
import { claveFecha, esIndiceAutomatico, fechasDeIndice, inicioDelPeriodo, proponerAjuste } from "@/lib/indices";

function guarantorIndices(formData: FormData): number[] {
  const indices = new Set<number>();
  for (const key of formData.keys()) {
    const match = key.match(/^guarantors\.(\d+)\./);
    if (match) indices.add(Number(match[1]));
  }
  return [...indices].sort((a, b) => a - b);
}

// Una colocación FIRMADA queda cerrada — partes y agentes ya no se
// tocan más (si hay que corregir algo, es "eliminar definitivamente" y
// recargar, ver eliminarContratoDefinitivo). No aplica a un contrato
// administrado: ese sigue su propio ciclo (ACTIVO/FINALIZADO/...), acá
// solo se corta cuando es una colocación (isAdministered false) ya
// firmada.
async function assertColocacionEditable(tx: Prisma.TransactionClient, contractId: number) {
  const contract = await tx.contract.findUniqueOrThrow({
    where: { id: contractId },
    select: { isAdministered: true, status: true },
  });
  if (!contract.isAdministered && contract.status === "FIRMADO") {
    throw new Error("Esta colocación ya está firmada — no se puede editar. Si hay que corregir algo, eliminala y volvé a cargarla.");
  }
}

export async function buscarClientes(query: string) {
  await requirePermission("administraciones.crear");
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

export async function buscarUnidades(query: string) {
  await requirePermission("administraciones.crear");
  return buscarUnidadesYFichas(query);
}

// El alta devuelve el error en vez de tirarlo. Antes cualquier validación
// ("Falta Código de propiedad", un DNI repetido...) se lanzaba como
// excepción: caía en el error.tsx del backoffice, que reemplaza la
// página entera — el agente perdía todo lo que había cargado y, encima,
// en producción ese camino a veces se rompía y mostraba un error interno
// de React (#441) en vez del motivo. Ahora el formulario
// (ContractCreateForm) recibe { ok: false, error } y lo muestra al lado
// del botón, con todo lo cargado intacto para corregir y reenviar.
//
// requirePermission y el redirect final quedan FUERA del try a propósito:
// los dos se propagan internamente como excepciones de Next, y atraparlos
// los convertiría en un cartel de error en vez de una redirección (mismo
// criterio que comoError en usuarios/actions.ts).
export async function createContract(formData: FormData): Promise<ActionResult | void> {
  const profile = await requirePermission("administraciones.crear");

  let contract: { id: number };
  try {
    contract = await validarYCrearContrato(profile, formData);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return {
        ok: false,
        error:
          "Ya existe un registro con esos datos (por ejemplo, un cliente con el mismo DNI o una unidad con el mismo código). Buscalo y elegilo de la lista en vez de cargarlo de nuevo.",
      };
    }
    // Los errores de Prisma traen texto técnico que no le sirve a quien
    // carga — casi siempre es un corte de conexión con la base, que se
    // resuelve reintentando. Los de validación propios (new Error("Falta
    // ...")) sí se muestran tal cual: están escritos para el agente.
    const esErrorDePrisma =
      err instanceof Prisma.PrismaClientKnownRequestError ||
      err instanceof Prisma.PrismaClientUnknownRequestError ||
      err instanceof Prisma.PrismaClientInitializationError ||
      err instanceof Prisma.PrismaClientRustPanicError ||
      err instanceof Prisma.PrismaClientValidationError;
    if (err instanceof Error && !esErrorDePrisma) {
      return { ok: false, error: err.message };
    }
    console.error("createContract falló:", err);
    return {
      ok: false,
      error: "No se pudo guardar el contrato por un problema de conexión con la base. Probá de nuevo: lo que cargaste sigue en pantalla.",
    };
  }

  await subirDocumentosDelAlta(contract.id, profile.id, formData);

  revalidatePath("/backoffice/administraciones");
  redirect(`/backoffice/administraciones/${contract.id}`);
}

// En qué cartera (ContractGroup) entra un contrato nuevo. La cartera
// define quién lo administra (ver ContractGroupScope en auth.ts), así
// que un contrato administrado no puede nacer sin ella: quedaría sin
// encargado.
//   - Colocación (no se administra): sin cartera, como siempre.
//   - Renovación: hereda la del contrato que renueva (ver más abajo).
//   - Administrado: la cartera es obligatoria, y puede ser cualquiera —
//     quien carga (por ejemplo, el vendedor) elige la del encargado que
//     lo va a administrar, no necesariamente una suya. Él sigue viendo
//     la ficha en lectura por haberlo cargado.
// El campo no es `required` en el navegador a propósito: también aparece
// en las colocaciones, donde no aplica; por eso se valida acá.
async function resolverCarteraDelAlta(
  formData: FormData,
  isAdministered: boolean,
  esRenovacion: boolean
): Promise<number | null> {
  if (!isAdministered || esRenovacion) return null;
  const elegida = optionalInt(formData.get("groupId"));
  if (elegida === null) throw new Error('Elegí qué cartera va a administrar este contrato (campo "Cartera").');
  const existe = await withRetry(() => prisma.contractGroup.findUnique({ where: { id: elegida }, select: { id: true } }));
  if (!existe) throw new Error("La cartera elegida no existe. Elegí otra.");
  return elegida;
}

async function validarYCrearContrato(
  profile: Awaited<ReturnType<typeof requirePermission>>,
  formData: FormData
) {
  const startDate = requiredDate(formData.get("startDate"), "Fecha de inicio");
  const durationMonths = optionalInt(formData.get("durationMonths"));
  if (!durationMonths || durationMonths <= 0) throw new Error("La duración debe ser un número de meses mayor a 0");
  const endDate = computeEndDate(startDate, durationMonths);

  const rentAmount = requiredDecimal(formData.get("rentAmount"), "Monto del alquiler");
  const currency = requiredStr(formData.get("currency"), "Moneda");
  const isAdministered = formData.get("isAdministered") === "on";
  const managementFeePercent = isAdministered
    ? requiredDecimal(formData.get("managementFeePercent"), "Comisión de administración")
    : null;
  const indexationFrequencyMonths = isAdministered ? optionalInt(formData.get("indexationFrequencyMonths")) : null;
  const indexTypeId = isAdministered ? optionalInt(formData.get("indexTypeId")) : null;
  const conceptIds = formData
    .getAll("concepts")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  const guarantorIdxs = guarantorIndices(formData);
  const renewedFromContractId = optionalInt(formData.get("renewedFromContractId"));
  const paymentAlias = optionalStr(formData.get("paymentAlias"));
  const paymentCBU = optionalStr(formData.get("paymentCBU"));

  // Día de vencimiento del alquiler mensual — lo pacta cada contrato,
  // nunca se deriva del día en que arrancó (ver comentario en
  // buildPaymentSchedule). Si se deja vacío, cae al día de `startDate`
  // como fallback (mismo comportamiento que había antes de este campo).
  const paymentDueDayRaw = optionalInt(formData.get("paymentDueDay"));
  if (paymentDueDayRaw !== null && (paymentDueDayRaw < 1 || paymentDueDayRaw > 31)) {
    throw new Error("El día de vencimiento debe estar entre 1 y 31.");
  }
  const paymentDueDay = paymentDueDayRaw ?? startDate.getUTCDate();

  // El inquilino transfiere la comisión de administración directo a la
  // inmobiliaria (por separado de lo que le paga al propietario) — ver
  // comentario en el modelo Contract. Solo tiene sentido si se administra.
  const tenantPaysCommission = isAdministered && formData.get("tenantPaysCommission") === "on";
  const commissionAlias = tenantPaysCommission ? optionalStr(formData.get("commissionAlias")) : null;
  const commissionCBU = tenantPaysCommission ? optionalStr(formData.get("commissionCBU")) : null;

  // "A confirmar" (sin marcar) queda como null a propósito — recién se
  // sabe si esta renovación puntual va a cobrar comisión o no, y eso se
  // puede definir en cualquier momento, no solo al crear el contrato.
  const renewalCommissionExpectedRaw = optionalStr(formData.get("renewalCommissionExpected"));
  const renewalCommissionExpected =
    renewalCommissionExpectedRaw === "true" ? true : renewalCommissionExpectedRaw === "false" ? false : null;

  // Quién colocó este alquiler — siempre se puede cargar, haya o no una
  // comisión de colocación cobrada en este mismo paso (ver fieldset
  // "Agentes", separado del checkbox de comisión).
  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));

  // Comisión de colocación, opcional — se carga en el mismo alta si el
  // checkbox de ComisionAlquilerFields estaba tildado.
  const commissionAmount = optionalDecimal(formData.get("commissionAmount"));
  if (commissionAmount && !profile.permissions.includes("caja.comisiones.crear")) {
    throw new Error("No tenés permiso para cargar comisiones de alquiler.");
  }
  const commissionCurrency = optionalStr(formData.get("commissionCurrency")) ?? currency;
  const earnedAt = optionalStr(formData.get("earnedAt")) ? requiredDate(formData.get("earnedAt"), "Fecha de cierre") : startDate;

  // Renovar es administrar: solo el encargado de la cartera del contrato
  // que se renueva (el vendedor o el captador ven la ficha en lectura).
  if (renewedFromContractId) await assertContractInScope(renewedFromContractId, profile);
  const carteraDelAlta = await resolverCarteraDelAlta(formData, isAdministered, !!renewedFromContractId);

  // Se valida antes de la transacción para cortar con un mensaje claro y
  // sin crear nada (el mes futuro lo rechaza saldarLiquidacionesEnTx).
  const alDiaHastaRaw = isAdministered ? optionalStr(formData.get("alDiaHasta")) : null;
  const alDiaHasta = parseMes(alDiaHastaRaw);
  if (alDiaHastaRaw && !alDiaHasta) throw new Error('El campo "Al día hasta" no tiene un mes válido.');
  if (alDiaHasta) {
    const actual = mesActualArgentina();
    if (alDiaHasta.year * 12 + alDiaHasta.month > actual.year * 12 + actual.month) {
      throw new Error('"Al día hasta" no puede ser un mes futuro.');
    }
  }

  return withRetry(() =>
    prisma.$transaction(async (tx) => {
      // A propósito tolerante — a veces se conoce el negocio (unidad,
      // monto, comisión) antes de tener los datos completos de las
      // partes; se completan después desde la ficha del contrato (ver
      // actualizarPartesContrato).
      const ownerId = await resolveClientOptional(tx, formData, "owner", "Propietario");
      const tenantId = await resolveClientOptional(tx, formData, "tenant", "Inquilino");
      const unitId = await resolveUnit(tx, formData);

      // Una renovación hereda el grupo del contrato que renueva — sigue
      // siendo la misma cartera hasta que alguien lo reasigne a mano.
      //
      // Y antes de eso: solo se renueva lo que ADMINISTRAMOS. Una
      // colocación no se renueva (ver canRenovar en la ficha del
      // contrato) — si se colara una, crearRentalCommissionEnTx marcaría
      // la comisión como RENOVACION por el solo hecho de tener
      // renewedFromContractId, y esa plata saldría en Caja como
      // "Comisión de renovación" en vez de como una colocación nueva.
      // El botón ya no aparece para colocaciones, pero la URL
      // (?renovarDe=) se puede escribir a mano, así que se valida acá.
      let groupId: number | null = carteraDelAlta;
      if (renewedFromContractId) {
        const source = await tx.contract.findUniqueOrThrow({
          where: { id: renewedFromContractId },
          select: { groupId: true, isAdministered: true },
        });
        if (!source.isAdministered) {
          throw new Error(
            "Solo se puede renovar un contrato que administramos. Una colocación no se renueva: si el inquilino firma de nuevo, cargalo como una colocación nueva."
          );
        }
        groupId = source.groupId;
      }

      const createdContract = await tx.contract.create({
        data: {
          unitId,
          ownerId,
          tenantId,
          startDate,
          durationMonths,
          endDate,
          rentAmount,
          currency,
          // Una colocación no tiene el ciclo de vida de un alquiler
          // administrado (nunca pasa por ACTIVO) — es un hecho puntual:
          // se cargó (BORRADOR, todavía editable) y alguien la marca
          // como firmada después (ver marcarContratoFirmado).
          status: isAdministered ? "ACTIVO" : "BORRADOR",
          isAdministered,
          managementFeePercent,
          indexationFrequencyMonths,
          indexTypeId,
          nextIndexationDueAt: indexationFrequencyMonths ? addMonths(startDate, indexationFrequencyMonths) : null,
          notes: optionalStr(formData.get("notes")),
          paymentAlias,
          paymentCBU,
          paymentDueDay,
          tenantPaysCommission,
          commissionAlias,
          commissionCBU,
          renewedFromContractId,
          renewalCommissionExpected,
          groupId,
          vendedorAgentId,
          captadorAgentId,
          createdById: profile.id,
        },
      });

      if (guarantorIdxs.length > 0) {
        const guarantorClientIds = [];
        for (const i of guarantorIdxs) {
          guarantorClientIds.push(await resolveClient(tx, formData, `guarantors.${i}`, `Garante ${i + 1}`));
        }
        await tx.contractGuarantor.createMany({
          data: guarantorClientIds.map((clientId) => ({ contractId: createdContract.id, clientId })),
          skipDuplicates: true,
        });
      }

      if (conceptIds.length > 0) {
        await tx.contractConcept.createMany({
          data: conceptIds.map((conceptId) => ({ contractId: createdContract.id, conceptId })),
        });
      }

      // Sin administración no hay cronograma de liquidaciones — el
      // contrato queda solo como el registro del alquiler que cerramos.
      if (isAdministered) {
        const alquilerConcept = await tx.concept.findFirstOrThrow({ where: { isSystem: true } });
        const schedule = buildPaymentSchedule(startDate, durationMonths, paymentDueDay);

        // Todo en bloque (createMany + un findMany para recuperar los ids)
        // en vez de una fila a la vez: con contratos largos (24 meses x
        // varios conceptos) ir fila por fila en una sola transacción supera
        // el timeout dada la latencia que tiene esta conexión.
        await tx.payment.createMany({
          data: schedule.map((period) => ({ contractId: createdContract.id, ...period, currency })),
        });

        const createdPayments = await tx.payment.findMany({
          where: { contractId: createdContract.id },
          select: { id: true, periodYear: true, periodMonth: true },
        });
        const paymentIdByPeriod = new Map(
          createdPayments.map((p) => [`${p.periodYear}-${p.periodMonth}`, p.id])
        );

        const itemsData: { paymentId: number; conceptId: number; amount: string | null }[] = [];
        for (const period of schedule) {
          const paymentId = paymentIdByPeriod.get(`${period.periodYear}-${period.periodMonth}`)!;
          itemsData.push({ paymentId, conceptId: alquilerConcept.id, amount: rentAmount });
          for (const conceptId of conceptIds) {
            itemsData.push({ paymentId, conceptId, amount: null });
          }
        }
        await tx.paymentItem.createMany({ data: itemsData });

        // Contrato que ya venía corriendo: los meses hasta "Al día hasta"
        // se cobraron por fuera y nacen saldados, no como deuda.
        if (alDiaHasta) {
          await saldarLiquidacionesEnTx(tx, createdContract.id, alDiaHasta);
        }
      }

      if (commissionAmount) {
        // La renovación es una unidad de negocio sin reparto por agente
        // todavía (ver RentalCommission.origin) — vendedorAgentId/
        // captadorAgentId de acá arriba son la atribución del contrato,
        // no necesariamente quién corresponde a esta comisión puntual.
        await crearRentalCommissionEnTx(tx, {
          contractId: createdContract.id,
          amount: commissionAmount,
          currency: commissionCurrency,
          earnedAt,
          vendedorAgentId: renewedFromContractId ? null : vendedorAgentId,
          captadorAgentId: renewedFromContractId ? null : captadorAgentId,
          createdById: profile.id,
        });
      }

      return createdContract;
    },
    { timeout: 30000, maxWait: 15000 }
    )
  );
}

// Los documentos se suben después de que el contrato ya quedó guardado
// — un PDF que falla al subir nunca debe hacer perder el alta. Cada
// archivo es opcional e independiente de los demás.
async function subirDocumentosDelAlta(contractId: number, profileId: string, formData: FormData) {
  const documentFields: { field: string; type: DocumentType }[] = [
    { field: "contratoFile", type: "CONTRATO" },
    { field: "dniInquilinoFile", type: "DNI_INQUILINO" },
    { field: "dniGaranteFile", type: "DNI_GARANTE" },
    { field: "otroFile", type: "OTRO" },
  ];

  for (const { field, type } of documentFields) {
    const file = formData.get(field);
    if (!(file instanceof File) || file.size === 0) continue;

    try {
      const { storagePath } = await uploadContractDocument(contractId, file);
      await withRetry(() =>
        prisma.contractDocument.create({
          data: { contractId, type, fileName: file.name, storagePath, uploadedById: profileId },
        })
      );
    } catch (err) {
      console.error(`No se pudo subir ${field} para el contrato ${contractId}:`, err);
    }
  }
}

// Completa propietario/inquilino después del alta — a propósito no son
// obligatorios al cargar el contrato (ver resolveClientOptional en
// createContract): a veces se sabe el negocio antes de tener los datos
// completos de las partes.
export const actualizarPartesContrato = conAviso(async function actualizarPartesContrato(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      await assertColocacionEditable(tx, contractId);
      const ownerId = await resolveClientOptional(tx, formData, "owner", "Propietario");
      const tenantId = await resolveClientOptional(tx, formData, "tenant", "Inquilino");
      await tx.contract.update({ where: { id: contractId }, data: { ownerId, tenantId } });
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones");
});

export async function crearConcepto(name: string) {
  await requirePermission("administraciones.crear");
  const trimmed = name.trim();
  if (!trimmed) throw new Error("El nombre del concepto no puede estar vacío");

  const concept = await withRetry(() =>
    prisma.concept.upsert({ where: { name: trimmed }, create: { name: trimmed }, update: {} })
  );
  revalidatePath("/backoffice/administraciones/nuevo");
  return concept;
}

export async function crearIndexType(code: string) {
  await requirePermission("administraciones.crear");
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) throw new Error("El código del índice no puede estar vacío");

  const indexType = await withRetry(() =>
    prisma.indexType.upsert({ where: { code: trimmed }, create: { code: trimmed }, update: {} })
  );
  revalidatePath("/backoffice/administraciones/nuevo");
  return indexType;
}

export const subirDocumento = conAviso(async function subirDocumento(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Elegí un archivo PDF");
  const type = requiredStr(formData.get("type"), "Tipo de documento") as DocumentType;

  const { storagePath } = await uploadContractDocument(contractId, file);

  await withRetry(() =>
    prisma.contractDocument.create({
      data: { contractId, type, fileName: file.name, storagePath, uploadedById: profile.id },
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
});

export const guardarLiquidacion = conAviso(async function guardarLiquidacion(paymentId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  const itemIds = formData
    .getAll("itemId")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      // Una vez enviada (o cobrada) los montos quedan congelados — hay que
      // reabrirla explícitamente para volver a tocarlos, así lo que ya
      // se mandó al inquilino no cambia por una carga tardía.
      if (payment.status !== "PENDIENTE") {
        throw new Error("Esta liquidación ya está enviada — reabrila para poder editarla.");
      }

      await Promise.all(
        itemIds.map((itemId) =>
          tx.paymentItem.update({
            where: { id: itemId },
            data: {
              amount: (() => {
                const raw = formData.get(`amount.${itemId}`);
                const s = typeof raw === "string" ? raw.trim() : "";
                return s.length > 0 ? s : null;
              })(),
              notes: optionalStr(formData.get(`notes.${itemId}`)),
            },
          })
        )
      );
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
});

// Resultado que devuelven las acciones que se usan desde un diálogo,
// para poder mostrar en pantalla qué pasó en vez de tirar el error a la
// pantalla de error de toda la sección (ver FormWithFeedback).
export type LiquidacionResult = { ok: true; message: string } | { ok: false; error: string };

// Guarda TODA la liquidación de una vez: los montos de los conceptos que
// ya tenía, los conceptos puntuales que se agregaron y los que se
// quitaron, en una sola transacción.
//
// Existe porque hasta ahora eso eran tres acciones separadas
// (guardarLiquidacion / agregarConceptoLiquidacion /
// quitarConceptoLiquidacion), cada una con su formulario y su viaje al
// servidor: agregar un descuento mientras cargabas el mes te obligaba a
// guardar, esperar el re-render y seguir. Desde el modal de la lista de
// Liquidaciones se carga todo junto y se guarda una sola vez. Las tres
// acciones viejas siguen existiendo para la ficha de la liquidación.
//
// Un descuento se guarda como monto NEGATIVO (mismo criterio que
// agregarConceptoLiquidacion): a quien carga nunca se le pide tipear el
// signo, elige "Descuento" y el signo lo pone el servidor.
export async function guardarConceptosLiquidacion(
  paymentId: number,
  _prev: LiquidacionResult | null,
  formData: FormData
): Promise<LiquidacionResult> {
  // Fuera del try: si falta el permiso o el contrato no es de tu
  // cartera, estas dos redirigen/tiran a propósito y no hay que
  // convertirlo en un cartel dentro del modal.
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  try {
    // Montos de los conceptos que ya existían.
    const itemIds = formData
      .getAll("itemId")
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n));

    // Conceptos que se quitaron en el modal.
    const removeIds = new Set(
      formData
        .getAll("removeItemId")
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n))
    );

    // Conceptos nuevos: filas dinámicas `nuevos.N.{name,amount,type}`,
    // mismo criterio de índices no consecutivos que parseItemRows
    // (Presupuestos) — una fila borrada en el medio no corre a las demás.
    const nuevoIdx = new Set<number>();
    for (const key of formData.keys()) {
      const m = key.match(/^nuevos\.(\d+)\.name$/);
      if (m) nuevoIdx.add(Number(m[1]));
    }
    const nuevos = [...nuevoIdx]
      .sort((a, b) => a - b)
      .map((i) => ({
        name: optionalStr(formData.get(`nuevos.${i}.name`)),
        rawAmount: optionalDecimal(formData.get(`nuevos.${i}.amount`)),
        isDiscount: formData.get(`nuevos.${i}.type`) === "DESCUENTO",
      }))
      // Una fila que quedó agregada pero vacía no es un error de carga.
      .filter((row) => row.name !== null);

    await withRetry(() =>
      prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUniqueOrThrow({
          where: { id: paymentId },
          include: { items: { include: { concept: true } } },
        });
        if (payment.status !== "PENDIENTE") {
          throw new Error(
            "Esta liquidación ya está enviada — reabrila para poder modificarla."
          );
        }

        for (const itemId of itemIds) {
          if (removeIds.has(itemId)) continue;
          const raw = formData.get(`amount.${itemId}`);
          const s = typeof raw === "string" ? raw.trim() : "";
          await tx.paymentItem.update({
            where: { id: itemId },
            data: {
              amount: s.length > 0 ? s : null,
              notes: optionalStr(formData.get(`notes.${itemId}`)),
            },
          });
        }

        for (const itemId of removeIds) {
          const item = payment.items.find((i) => i.id === itemId);
          if (!item) continue;
          // El de Alquiler es obligatorio, igual que en
          // quitarConceptoLiquidacion.
          if (item.concept.isSystem) {
            throw new Error("No se puede quitar el concepto de Alquiler.");
          }
          await tx.paymentItem.delete({ where: { id: itemId } });
        }

        // Los que sobreviven, para no crear dos veces el mismo concepto
        // en una misma liquidación.
        const conceptIdsPresentes = new Set(
          payment.items.filter((i) => !removeIds.has(i.id)).map((i) => i.conceptId)
        );

        for (const row of nuevos) {
          const concept = await tx.concept.upsert({
            where: { name: row.name! },
            create: { name: row.name! },
            update: {},
          });
          if (conceptIdsPresentes.has(concept.id)) {
            throw new Error(`Esta liquidación ya tiene un ítem de "${concept.name}".`);
          }
          conceptIdsPresentes.add(concept.id);

          const amount =
            row.rawAmount === null
              ? null
              : row.isDiscount
                ? (-Math.abs(Number(row.rawAmount))).toFixed(2)
                : row.rawAmount;

          await tx.paymentItem.create({ data: { paymentId, conceptId: concept.id, amount } });
        }
      })
    );

    const payment = await withRetry(() =>
      prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { contractId: true } })
    );
    revalidatePath("/backoffice/administraciones/liquidaciones");
    revalidatePath(`/backoffice/administraciones/${payment.contractId}`);
    revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);

    const agregados = nuevos.length;
    const quitados = removeIds.size;
    const detalle = [
      agregados > 0 && `${agregados} concepto${agregados === 1 ? "" : "s"} agregado${agregados === 1 ? "" : "s"}`,
      quitados > 0 && `${quitados} quitado${quitados === 1 ? "" : "s"}`,
    ].filter(Boolean);

    return {
      ok: true,
      message: detalle.length > 0 ? `Liquidación guardada — ${detalle.join(", ")}.` : "Liquidación guardada.",
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo guardar la liquidación." };
  }
}

// Agrega un concepto puntual a ESTA liquidación (ej. "Mora" solo el mes
// que se pagó tarde) — a diferencia de los conceptos recurrentes del
// contrato (Expensas, Agua...), que salen en todos los períodos, este
// es caso por caso. Reutiliza el catálogo de Concept (upsert por
// nombre) para no duplicar "Mora" como texto suelto cada vez.
export const agregarConceptoLiquidacion = conAviso(async function agregarConceptoLiquidacion(paymentId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  const conceptName = requiredStr(formData.get("conceptName"), "Concepto");
  const rawAmount = optionalDecimal(formData.get("amount"));
  // "Descuento" (ej. el inquilino se hizo cargo de un gasto del
  // propietario ese mes) resta del total en vez de sumar — nunca se le
  // pide a quien carga que tipee el signo, se toma el valor absoluto y
  // se le aplica el signo según el tipo elegido.
  const isDiscount = formData.get("itemType") === "DESCUENTO";
  const amount = rawAmount === null ? null : isDiscount ? (-Math.abs(Number(rawAmount))).toFixed(2) : rawAmount;

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (payment.status !== "PENDIENTE") {
        throw new Error("Esta liquidación ya está enviada — reabrila para poder agregar conceptos.");
      }

      const concept = await tx.concept.upsert({
        where: { name: conceptName.trim() },
        create: { name: conceptName.trim() },
        update: {},
      });

      const existing = await tx.paymentItem.findFirst({ where: { paymentId, conceptId: concept.id } });
      if (existing) {
        throw new Error(`Esta liquidación ya tiene un ítem de "${concept.name}".`);
      }

      await tx.paymentItem.create({ data: { paymentId, conceptId: concept.id, amount } });
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
});

// Saca un concepto puntual de esta liquidación (ej. si se agregó Mora
// por error) — nunca el de Alquiler, que es obligatorio.
export const quitarConceptoLiquidacion = conAviso(async function quitarConceptoLiquidacion(paymentId: number, itemId: number) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (payment.status !== "PENDIENTE") {
        throw new Error("Esta liquidación ya está enviada — reabrila para poder quitar conceptos.");
      }

      const item = await tx.paymentItem.findUniqueOrThrow({ where: { id: itemId }, include: { concept: true } });
      if (item.concept.isSystem) {
        throw new Error("No se puede quitar el concepto de Alquiler.");
      }

      await tx.paymentItem.delete({ where: { id: itemId } });
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
});

// Congela los montos cargados y deja la liquidación lista para mandarle
// al inquilino (ver el PDF exportable) — el paso intermedio entre "la
// estoy armando" y "ya la cobré" que antes no existía.
export const marcarLiquidacionEnviada = conAviso(async function marcarLiquidacionEnviada(paymentId: number) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  // Como en la locación: no se le liquida un mes nuevo al inquilino
  // mientras deba uno anterior (ver lib/imputacion.ts).
  const aEnviar = await withRetry(() =>
    prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { contractId: true, periodYear: true, periodMonth: true },
    })
  );
  const deudas = await withRetry(() => deudasAnterioresDe(prisma, [aEnviar.contractId], aEnviar));
  const motivo = motivoNoEnviar(deudas.get(aEnviar.contractId) ?? [], aEnviar);
  if (motivo) throw new Error(motivo);

  await withRetry(() =>
    prisma.payment.updateMany({
      where: { id: paymentId, status: "PENDIENTE" },
      data: { status: "ENVIADA", sentAt: new Date(), sentById: profile.id },
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
  revalidatePath(`/backoffice/administraciones/${payment.contractId}`);
});

// Vuelve una liquidación enviada a Pendiente para poder corregir un
// monto antes de que se cobre — no aplica una vez que ya recibió algún
// cobro (Parcial o Pagada), porque ahí ya hay plata real de por medio.
export const reabrirLiquidacion = conAviso(async function reabrirLiquidacion(paymentId: number) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  await withRetry(() =>
    prisma.payment.updateMany({
      where: { id: paymentId, status: "ENVIADA" },
      data: { status: "PENDIENTE", sentAt: null, sentById: null },
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
  revalidatePath(`/backoffice/administraciones/${payment.contractId}`);
});

// Registra un cobro contra la liquidación — total o parcial, según si
// el monto ingresado (sumado a lo ya cobrado antes) llega al total o
// no. La comisión de administración (CashMovement) recién se reconoce
// cuando el acumulado llega al total: no se prorratea por cada cobro
// parcial, para no inventar un criterio de a qué concepto (alquiler,
// expensas...) corresponde cada pago parcial.
export const registrarCobro = conAviso(async function registrarCobro(paymentId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  const amount = requiredDecimal(formData.get("amount"), "Monto cobrado");
  const paidAt = optionalStr(formData.get("paidAt")) ? requiredDate(formData.get("paidAt"), "Fecha") : new Date();
  const method = requiredStr(formData.get("method"), "Medio de cobro") as "EFECTIVO" | "TRANSFERENCIA";
  if (method !== "EFECTIVO" && method !== "TRANSFERENCIA") throw new Error("Medio de cobro inválido");
  // A quién le entró la plata — ver PaymentRecipient. Es lo que define si
  // después hay que girarle al propietario o si lo que queda pendiente es
  // cobrar nuestra comisión.
  const receivedBy = requiredStr(formData.get("receivedBy"), "Destinatario del pago") as
    | "INMOBILIARIA"
    | "PROPIETARIO";
  if (receivedBy !== "INMOBILIARIA" && receivedBy !== "PROPIETARIO") {
    throw new Error("Destinatario del pago inválido");
  }
  const notes = optionalStr(formData.get("notes"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: { id: true, contractId: true, periodYear: true, periodMonth: true, status: true },
      });
      if (payment.status === "PAGADO") {
        throw new Error("Esta liquidación ya está pagada.");
      }

      // Como en la locación, el pago se toma primero a cuenta de la
      // deuda más vieja y recién lo que sobra paga este mes (ver
      // lib/imputacion.ts). Sin deuda anterior, va todo a este mes.
      const deudas = (await deudasAnterioresDe(tx, [payment.contractId], payment)).get(payment.contractId) ?? [];
      const partes = imputarCobro(deudas, payment, Number(amount));

      for (const parte of partes) {
        const imputadoDesdeOtroMes = parte.paymentId !== paymentId;
        const nota = imputadoDesdeOtroMes
          ? [`Imputado a deuda (cobro registrado en ${nombrePeriodo(payment)})`, notes].filter(Boolean).join(" · ")
          : notes;
        await tx.paymentPartialPayment.create({
          data: {
            paymentId: parte.paymentId,
            amount: parte.monto,
            paidAt,
            method,
            receivedBy,
            notes: nota,
            createdById: profile.id,
          },
        });

        // El total de la liquidación (lo que paga el inquilino) es
        // independiente de si la inmobiliaria ya tiene en mano su propia
        // comisión de administración — eso se confirma aparte en Caja >
        // Administración (confirmarCobroComision), porque muchas veces el
        // inquilino transfiere directo al propietario y ese cobro llega
        // en otro momento.
        const liquidacion = await tx.payment.findUniqueOrThrow({
          where: { id: parte.paymentId },
          include: { items: true, partialPayments: true },
        });
        const total = paymentTotal(liquidacion.items);
        const cobradoAcumulado = liquidacion.partialPayments.reduce((sum, p) => sum + Number(p.amount), 0);
        await tx.payment.update({
          where: { id: parte.paymentId },
          data:
            cobradoAcumulado >= total
              ? { status: "PAGADO", paidAt, paidAmount: cobradoAcumulado }
              : { status: "PARCIAL", paidAmount: cobradoAcumulado },
        });
      }
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
  revalidatePath(`/backoffice/administraciones/${payment.contractId}`);
  revalidatePath("/backoffice/administraciones/liquidaciones");
  revalidatePath("/backoffice/caja");
});

// Registra que la inmobiliaria le entregó al propietario el neto de esta
// liquidación — evento propio, posterior e independiente de que el
// inquilino haya pagado (registrarCobro) y de que se haya confirmado el
// cobro de la comisión (confirmarCobroComision): suelen pasar en
// momentos distintos. No admite parcial, es un solo evento.
export const registrarPagoPropietario = conAviso(async function registrarPagoPropietario(paymentId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.pagos");
  await assertPaymentInScope(paymentId, profile);

  const paidAt = optionalStr(formData.get("ownerPaidAt"))
    ? requiredDate(formData.get("ownerPaidAt"), "Fecha")
    : new Date();
  const method = requiredStr(formData.get("method"), "Medio de pago") as "EFECTIVO" | "TRANSFERENCIA";
  if (method !== "EFECTIVO" && method !== "TRANSFERENCIA") throw new Error("Medio de pago inválido");

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: { partialPayments: { select: { receivedBy: true } } },
      });
      if (payment.status !== "PAGADO") {
        throw new Error("Esta liquidación todavía no está totalmente cobrada por el inquilino.");
      }
      if (payment.ownerPaidAt) {
        throw new Error("Ya se registró el pago al propietario.");
      }
      if (payment.saldadaPreSistema) {
        throw new Error("Este mes se cobró antes de cargar el contrato en el sistema: no hay giro al propietario que registrar.");
      }
      // Si TODOS los cobros fueron directo al propietario, no hay neto
      // que girarle: él ya tiene la plata. Registrarlo igual documentaría
      // una transferencia que nunca existió — que es justo lo que el
      // sistema venía obligando a hacer. Se exige que haya al menos un
      // cobro registrado para poder afirmarlo: los cobros viejos sin
      // `receivedBy` no permiten descartar nada y pasan como antes.
      const cobros = payment.partialPayments;
      const todoAlPropietario =
        cobros.length > 0 && cobros.every((c) => c.receivedBy === "PROPIETARIO");
      if (todoAlPropietario) {
        throw new Error(
          "El inquilino le pagó directo al propietario — no hay neto que girarle. Lo que queda pendiente es cobrar la comisión de administración."
        );
      }

      await tx.payment.update({
        where: { id: paymentId },
        data: { ownerPaidAt: paidAt, ownerPaymentMethod: method, ownerPaidById: profile.id },
      });
    })
  );

  const payment = await withRetry(() => prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  revalidatePath(`/backoffice/administraciones/${payment.contractId}/liquidaciones/${paymentId}`);
  revalidatePath(`/backoffice/administraciones/${payment.contractId}`);
  revalidatePath("/backoffice/administraciones/liquidaciones");
});

// La actualización se carga como % (no como un monto nuevo tipeado a
// mano) — el sistema calcula el monto resultante y lo congela en
// Indexation.newAmount, pero guarda también el % (Indexation.percentage)
// para poder reimprimir después el comprobante ("Alquiler actual X,
// actualización por índice Y%, valor actualizado Z" — ver
// indexaciones/[indexationId]/imprimir).
export const aplicarIndexacion = conAviso(async function aplicarIndexacion(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.indexacion");
  await assertContractInScope(contractId, profile);

  const percentage = requiredDecimal(formData.get("percentage"), "% de actualización");
  if (Number(percentage) <= -100) {
    throw new Error("El porcentaje no puede ser -100% o menos (dejaría el alquiler en cero o negativo).");
  }
  const indexTypeId = optionalInt(formData.get("indexTypeId"));
  const notes = optionalStr(formData.get("notes"));

  // Carga manual por %: para índices sin fuente automática (CAC, pactos
  // puntuales) o como respaldo. Corte, próximo vencimiento y qué
  // liquidaciones toca: igual que la automática (ver
  // escribirActualizacionEnTx en lib/actualizaciones.ts).
  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUniqueOrThrow({ where: { id: contractId } });
      const newAmount = new Prisma.Decimal(contract.rentAmount)
        .mul(new Prisma.Decimal(1).add(new Prisma.Decimal(percentage).div(100)))
        .toDecimalPlaces(2);

      await escribirActualizacionEnTx(tx, contractId, {
        newAmount,
        percentage: new Prisma.Decimal(percentage),
        indexTypeId,
        notes,
        appliedById: profile.id,
      });
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones/actualizaciones");
});

// Aplica la actualización calculada por el sistema desde los valores de
// ICL/IPC (botón "Aplicar" de Actualizaciones). Todo se recalcula acá con
// los valores de la base: lo que mostró la pantalla es solo la propuesta.
// `fechaAjuste` es el corte que se vio al confirmar: si ya no es el
// pendiente (otra persona lo aplicó, o un doble clic), se corta en vez de
// aplicar el período siguiente sin que nadie lo haya revisado.
export const aplicarActualizacionAutomatica = conAviso(async function aplicarActualizacionAutomatica(
  contractId: number,
  fechaAjuste: string
) {
  const profile = await requirePermission("administraciones.indexacion");
  await assertContractInScope(contractId, profile);

  await withRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const contract = await tx.contract.findUniqueOrThrow({ where: { id: contractId }, include: { indexType: true } });
        if (!contract.nextIndexationDueAt || claveFecha(contract.nextIndexationDueAt) !== fechaAjuste) {
          throw new Error("Esta actualización ya no es la pendiente del contrato (¿ya se aplicó?). Recargá la página.");
        }
        if (!esIndiceAutomatico(contract.indexType?.code) || !contract.indexationFrequencyMonths || !contract.indexTypeId) {
          throw new Error("Este contrato no tiene un índice con cálculo automático (ICL o IPC) y frecuencia cargados.");
        }

        const indexTypeId = contract.indexTypeId;
        const inicio = inicioDelPeriodo(contract.startDate, contract.indexationFrequencyMonths, contract.nextIndexationDueAt);
        const fechas = fechasDeIndice(contract.indexType!.code as "ICL" | "IPC", inicio, contract.nextIndexationDueAt);
        const valores = await tx.indexValue.findMany({
          where: { indexTypeId, date: { in: [fechas.base, fechas.final] } },
        });
        const valorEn = (f: Date) => valores.find((v) => claveFecha(v.date) === claveFecha(f))?.value;

        const p = proponerAjuste({
          codigo: contract.indexType!.code as "ICL" | "IPC",
          startDate: contract.startDate,
          frecuenciaMeses: contract.indexationFrequencyMonths,
          fechaAjuste: contract.nextIndexationDueAt,
          montoActual: contract.rentAmount,
          valorEn,
        });
        if (p.estado !== "lista") {
          throw new Error("Todavía falta publicar algún valor del índice para este período.");
        }

        await escribirActualizacionEnTx(tx, contractId, {
          newAmount: new Prisma.Decimal(p.montoNuevo),
          percentage: new Prisma.Decimal(p.porcentaje),
          indexTypeId,
          notes: null,
          appliedById: profile.id,
          automatico: {
            coefficient: p.coeficiente,
            baseIndexDate: p.base.fecha,
            baseIndexValue: p.base.valor,
            finalIndexDate: p.final.fecha,
            finalIndexValue: p.final.valor,
          },
        });
      },
      { timeout: 30000, maxWait: 15000 }
    )
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones/actualizaciones");
});

export const revertirUltimaActualizacion = conAviso(async function revertirUltimaActualizacion(contractId: number) {
  const profile = await requirePermission("administraciones.indexacion");
  await assertContractInScope(contractId, profile);

  await withRetry(() =>
    prisma.$transaction((tx) => revertirUltimaActualizacionEnTx(tx, contractId), { timeout: 30000, maxWait: 15000 })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones/actualizaciones");
});

// Mismo proceso que el cron diario (/api/indices), a pedido. Devuelve
// error si alguna fuente falló, para que se vea en el aviso.
export const actualizarIndicesAhora = conAviso(async function actualizarIndicesAhora() {
  await requirePermission("administraciones.indexacion");
  const resumen = await actualizarValoresIndices();
  revalidatePath("/backoffice/administraciones/actualizaciones");
  const fallas = resumen.filter((r) => !r.ok);
  if (fallas.length > 0) {
    throw new Error(`No se pudo actualizar: ${fallas.map((f) => `${f.codigo} (${!f.ok ? f.error : ""})`).join(", ")}`);
  }
});

export const finalizarContrato = conAviso(async function finalizarContrato(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  const status = requiredStr(formData.get("status"), "Estado") as "FINALIZADO" | "RESCINDIDO";
  if (status !== "FINALIZADO" && status !== "RESCINDIDO") {
    throw new Error("Estado inválido");
  }
  const terminationReason = optionalStr(formData.get("terminationReason"));
  // Fecha efectiva elegida en el diálogo (entrega de llaves); antes era
  // siempre "ahora". No puede ser futura ni anterior al inicio.
  const terminatedAt = optionalStr(formData.get("terminatedAt"))
    ? requiredDate(formData.get("terminatedAt"), "Fecha efectiva")
    : new Date();
  if (terminatedAt.getTime() > Date.now()) throw new Error("La fecha efectiva no puede ser futura.");

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const actual = await tx.contract.findUniqueOrThrow({ where: { id: contractId }, select: { status: true, startDate: true } });
      if (actual.status !== "ACTIVO") throw new Error("Este contrato ya no está activo.");
      if (terminatedAt < actual.startDate) throw new Error("La fecha efectiva es anterior al inicio del contrato.");
      await tx.contract.update({
        where: { id: contractId },
        data: { status, terminatedAt, terminationReason },
      });

      // Los períodos posteriores a la baja (ej. rescindir a mitad de
      // contrato) nunca van a liquidarse — el inquilino ya se fue. Se
      // borran solo si todavía no tuvieron actividad real (Pendiente);
      // uno ya Enviado/Parcial/Pagado queda como está, no se pierde ese
      // registro. En un contrato que termina en su fecha natural esto
      // no borra nada, porque ya no quedan períodos futuros.
      await tx.payment.deleteMany({
        where: { contractId, status: "PENDIENTE", dueDate: { gt: terminatedAt } },
      });
    })
  );
  // Quién lo cerró y cuándo, en los logs (el contrato todavía no tiene
  // columna para el responsable: ver docs/pendientes-bd.md).
  console.log(`[finalizarContrato] contrato ${contractId} → ${status} al ${terminatedAt.toISOString().slice(0, 10)} por ${profile.id}`);

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones");
  revalidatePath("/backoffice/administraciones/liquidaciones");
});

// Cierra una colocación (isAdministered false) — el encargado de
// coordinar el cierre con la escribana confirma que ya se firmó. A
// partir de acá, partes y agentes quedan bloqueados (ver
// assertColocacionEditable); el cobro de la comisión de colocación
// sigue funcionando exactamente igual, nunca se bloquea.
export const marcarContratoFirmado = conAviso(async function marcarContratoFirmado(contractId: number) {
  const profile = await requirePermission("administraciones.firmar");
  await assertContractInScope(contractId, profile);

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUniqueOrThrow({
        where: { id: contractId },
        select: { isAdministered: true, status: true },
      });
      if (contract.isAdministered) {
        throw new Error("Un contrato administrado no usa este estado — esto es solo para colocaciones.");
      }
      if (contract.status !== "BORRADOR") {
        throw new Error("Esta colocación ya está firmada.");
      }
      await tx.contract.update({ where: { id: contractId }, data: { status: "FIRMADO" } });
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
});

// Anula un contrato cargado por error — a diferencia de finalizarContrato
// (el alquiler pasó de verdad y terminó), esto es "nunca debió existir".
// Solo se permite si todavía no movió plata: sin comisión de alquiler
// cargada y sin liquidaciones Cargadas/Pagadas. Si ya movió plata, hay
// que finalizarlo en vez de anularlo — borrar liquidaciones ya cobradas
// rompería la caja. Las liquidaciones que quedaban pendientes se borran
// porque, al anular, nunca van a llegar a cobrarse.
export const anularContrato = conAviso(async function anularContrato(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  const reason = optionalStr(formData.get("terminationReason"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUniqueOrThrow({
        where: { id: contractId },
        include: { rentalCommission: true, payments: { select: { status: true, saldadaPreSistema: true } } },
      });

      if (!contract.isAdministered && contract.status === "FIRMADO") {
        throw new Error("Esta colocación ya está firmada — no se puede anular. Para corregirla, usá \"Eliminar definitivamente\".");
      }

      if (contract.rentalCommission) {
        throw new Error("Este contrato ya tiene una comisión de alquiler cargada — no se puede anular, hay que finalizarlo.");
      }
      // Las saldadas antes del sistema no son plata que haya pasado por
      // acá — no impiden anular un alta recién hecha.
      const yaMovioPlata = contract.payments.some(
        (p) => !p.saldadaPreSistema && (p.status === "PAGADO" || p.status === "PARCIAL" || p.status === "ENVIADA")
      );
      if (yaMovioPlata) {
        throw new Error("Este contrato ya tiene liquidaciones enviadas, cobradas o parciales — no se puede anular, hay que finalizarlo.");
      }

      await tx.payment.deleteMany({ where: { contractId } });

      await tx.contract.update({
        where: { id: contractId },
        data: { status: "ANULADO", terminatedAt: new Date(), terminationReason: reason },
      });
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones");
});

// Elimina un contrato POR COMPLETO, con todo lo que tenga cargado
// encima: liquidaciones, cobros, indexaciones, comisión de alquiler y
// sus cuotas/cobros, pagos ya hechos a agentes por esa comisión,
// documentos (fila + archivo real del bucket). A diferencia de
// anularContrato (que solo deshace un alta reciente sin plata movida
// todavía), esto sirve para corregir una carga errónea aunque YA se
// haya operado sobre el contrato — el costo es perder ese historial
// para siempre, por eso pide un permiso aparte de
// administraciones.crear, pensado para no dárselo a cualquiera.
//
// Orden de borrado dentro de la transacción: primero los CashMovement
// que referencian liquidaciones/comisión/cuotas (nada más los bloquea,
// pero ninguno de esos tiene onDelete Cascade), después lo que sí
// cascadea solo una vez despejado ese bloqueo. AgentDebtPayment no tiene
// FK real (sourceId es polimórfico) así que se limpia a mano aparte.
export const eliminarContratoDefinitivo = conAviso(async function eliminarContratoDefinitivo(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.eliminar");
  await assertContractInScope(contractId, profile);
  const reason = optionalStr(formData.get("reason"));
  // No hay tabla de auditoría en este sistema todavía — el registro
  // queda al menos en los logs del servidor, ya que de la fila misma no
  // va a quedar nada.
  console.log(`[eliminarContratoDefinitivo] contrato ${contractId} eliminado por ${profile.id}. Motivo: ${reason ?? "(sin motivo)"}`);

  const contract = await withRetry(() =>
    prisma.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: {
        unitId: true,
        renewals: { select: { id: true } },
        documents: { select: { storagePath: true } },
      },
    })
  );

  if (contract.renewals.length > 0) {
    throw new Error(
      "Este contrato tiene una renovación cargada que depende de él — hay que eliminar (o desvincular) esa renovación primero."
    );
  }

  await withRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const payments = await tx.payment.findMany({ where: { contractId }, select: { id: true } });
        const paymentIds = payments.map((p) => p.id);
        if (paymentIds.length > 0) {
          await tx.cashMovement.deleteMany({ where: { paymentId: { in: paymentIds } } });
        }

        const rentalCommission = await tx.rentalCommission.findUnique({
          where: { contractId },
          select: { id: true },
        });

        if (rentalCommission) {
          const installments = await tx.commissionInstallment.findMany({
            where: { rentalCommissionId: rentalCommission.id },
            select: { id: true },
          });
          const installmentIds = installments.map((i) => i.id);
          if (installmentIds.length > 0) {
            await tx.cashMovement.deleteMany({ where: { commissionInstallmentId: { in: installmentIds } } });
          }
          await tx.cashMovement.deleteMany({ where: { rentalCommissionId: rentalCommission.id } });

          // Lo ya pagado a agentes por esta comisión deja de tener a qué
          // referirse si la comisión desaparece — no es un FK real
          // (sourceId es polimórfico), Prisma no lo cascadea solo.
          await tx.agentDebtPayment.deleteMany({
            where: { sourceType: "RENTAL_COMMISSION", sourceId: rentalCommission.id },
          });

          // CommissionInstallment cascadea solo al borrar RentalCommission
          // (onDelete: Cascade), pero recién ahora que sus propios
          // CashMovement ya no existen.
          await tx.rentalCommission.delete({ where: { id: rentalCommission.id } });
        }

        // Payment cascadea PaymentItem/PaymentPartialPayment solos, pero
        // recién ahora que su CashMovement ya no existe.
        await tx.payment.deleteMany({ where: { contractId } });

        await tx.indexation.deleteMany({ where: { contractId } });

        // Guarantors/Concepts/Documents ya cascadean solos al borrar el
        // contrato (onDelete: Cascade) — los archivos reales de
        // Documents en el bucket se limpian aparte, después de que esta
        // transacción confirme.
        await tx.contract.delete({ where: { id: contractId } });
      },
      { timeout: 30000, maxWait: 15000 }
    )
  );

  if (contract.documents.length > 0) {
    await deleteContractDocuments(contract.documents.map((d) => d.storagePath)).catch((err) => {
      console.error(`No se pudieron borrar los archivos del contrato ${contractId} del bucket:`, err);
    });
  }

  revalidatePath("/backoffice/administraciones");
  revalidatePath("/backoffice/administraciones/liquidaciones");
  revalidatePath("/backoffice/administraciones/actualizaciones");
  revalidatePath("/backoffice/caja");
  revalidatePath(`/backoffice/historial/${contract.unitId}`);
  redirect("/backoffice/administraciones");
});

// Corrige/completa el vendedor y captador de un contrato ya cargado —
// necesario para contratos viejos, dados de alta antes de que estos
// campos existieran, o para arreglar un error de carga.
export const actualizarAgentesContrato = conAviso(async function actualizarAgentesContrato(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  const vendedorAgentId = optionalStr(formData.get("vendedorAgentId"));
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      await assertColocacionEditable(tx, contractId);
      await tx.contract.update({
        where: { id: contractId },
        data: { vendedorAgentId, captadorAgentId },
      });
    })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
});

// Editable en cualquier momento del contrato, no solo cerca del
// vencimiento — "a confirmar" (sin marcar) vuelve a null a propósito,
// para poder deshacer una marca puesta de más. Solo "Sí" entra a la
// proyección financiera (ver getProjection).
export const actualizarRenovacionEsperada = conAviso(async function actualizarRenovacionEsperada(contractId: number, formData: FormData) {
  const profile = await requirePermission("administraciones.crear");
  await assertContractInScope(contractId, profile);

  const raw = optionalStr(formData.get("renewalCommissionExpected"));
  const renewalCommissionExpected = raw === "true" ? true : raw === "false" ? false : null;

  await withRetry(() =>
    prisma.contract.update({ where: { id: contractId }, data: { renewalCommissionExpected } })
  );

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones/actualizaciones");
});

// Grupos de contratos (carteras): quién ve/gestiona qué. Se crean vacíos
// y se les asignan contratos ya existentes después (asignarContratosAGrupo)
// — no hace falta elegir el grupo al cargar el contrato.
// Asignación masiva desde el listado de contratos (tildás varios,
// elegís el grupo) — `groupId` vacío desasigna (vuelve a "sin grupo").
export const asignarContratosAGrupo = conAviso(async function asignarContratosAGrupo(formData: FormData) {
  await requirePermission("administraciones.grupos.gestionar");

  const groupId = optionalInt(formData.get("groupId"));
  const contractIds = formData
    .getAll("contractIds")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  if (contractIds.length === 0) throw new Error("Seleccioná al menos un contrato.");

  await withRetry(() =>
    prisma.contract.updateMany({ where: { id: { in: contractIds } }, data: { groupId } })
  );

  revalidatePath("/backoffice/administraciones");
  revalidatePath("/backoffice/usuarios/grupos");
});

// Reasignar el grupo de un contrato puntual desde su propia ficha —
// alternativa a la asignación masiva del listado.
export const asignarGrupoContrato = conAviso(async function asignarGrupoContrato(contractId: number, formData: FormData) {
  await requirePermission("administraciones.grupos.gestionar");

  const groupId = optionalInt(formData.get("groupId"));

  await withRetry(() => prisma.contract.update({ where: { id: contractId }, data: { groupId } }));

  revalidatePath(`/backoffice/administraciones/${contractId}`);
  revalidatePath("/backoffice/administraciones");
});

// Corrige el esquema de actualización de un contrato ya cargado: cada
// cuántos meses se actualiza y con qué índice.
//
// SOLO ADMIN, y a propósito. No es parte de la operación diaria: existe
// para arreglar un error de carga o una renegociación, que son
// excepciones. Por eso va con requireAdmin (el rol) y no con un permiso
// nuevo — a un ADMIN se le dan todos los permisos automáticamente, así
// que una clave nueva no reservaría nada: se le podría otorgar a un
// agente y quedaría igualado.
//
// Hasta ahora esto solo se podía tocar entrando a la base a mano, y ahí
// está el verdadero motivo de esta pantalla: hay que cambiar DOS
// columnas juntas y la segunda es derivada. Cambiar solo el plazo deja
// la próxima fecha vieja, y el sistema sigue avisando cuando no
// corresponde.
export async function corregirEsquemaActualizacion(
  contractId: number,
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  await requireAdmin();

  try {
    const contract = await withRetry(() =>
      prisma.contract.findUniqueOrThrow({
        where: { id: contractId },
        select: {
          isAdministered: true,
          startDate: true,
          indexationFrequencyMonths: true,
          nextIndexationDueAt: true,
        },
      })
    );

    if (!contract.isAdministered) {
      return { ok: false, error: "Este contrato no se administra: no tiene esquema de actualización." };
    }

    const meses = optionalInt(formData.get("indexationFrequencyMonths"));
    if (meses !== null && (meses < 1 || meses > 60)) {
      return { ok: false, error: "El plazo tiene que estar entre 1 y 60 meses. Vacío = no se actualiza." };
    }
    const indexTypeId = optionalInt(formData.get("indexTypeId"));

    // El ancla del cronograma, que es lo que NO hay que mover.
    //
    // El sistema avanza la fecha como "la que tocaba + plazo" (ver
    // registrarIndexacion), así que la última fecha de corte real es
    // `nextIndexationDueAt - plazo viejo`. Desde ahí se recuenta con el
    // plazo nuevo y el cronograma sigue cayendo los mismos días.
    //
    // Si nunca se actualizó (o no tenía esquema), el ancla es el inicio
    // del contrato, igual que en el alta.
    const ancla =
      contract.nextIndexationDueAt && contract.indexationFrequencyMonths
        ? addMonths(contract.nextIndexationDueAt, -contract.indexationFrequencyMonths)
        : contract.startDate;

    const proxima = meses ? addMonths(ancla, meses) : null;

    await withRetry(() =>
      prisma.contract.update({
        where: { id: contractId },
        data: {
          indexationFrequencyMonths: meses,
          indexTypeId,
          // Las dos juntas, siempre. Que esto no se pueda hacer a medias
          // es el motivo de que exista esta acción.
          nextIndexationDueAt: proxima,
        },
      })
    );

    revalidatePath(`/backoffice/administraciones/${contractId}`);
    revalidatePath("/backoffice/administraciones");
    revalidatePath("/backoffice/administraciones/actualizaciones");

    if (!proxima) {
      return { ok: true, message: "Listo: este contrato queda sin actualizaciones programadas." };
    }

    const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "UTC" }).format(proxima);
    // Si la fecha recalculada ya pasó, el contrato aparece como atrasado
    // enseguida. Es correcto —con el plazo nuevo ese corte ya vencía—
    // pero es mejor avisarlo que dejar que aparezca una alerta de la
    // nada.
    const vencida = proxima.getTime() < Date.now();
    return {
      ok: true,
      message: `Actualiza cada ${meses} meses. La próxima pasa a ser el ${fecha}${
        vencida ? " — esa fecha ya pasó, así que figura como pendiente de actualizar." : "."
      }`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo corregir el esquema de actualización" };
  }
}

// "Saldar hasta…" de la ficha del contrato: los meses que se cobraron
// por fuera antes de que el contrato se cargara en el sistema (ver
// saldarLiquidacionesEnTx). Lo puede hacer quien registra cobros o quien
// carga contratos — es completar bien una carga, no un cobro nuevo.
export async function saldarLiquidacionesContrato(
  contractId: number,
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const profile = await requireAnyPermission(["administraciones.pagos", "administraciones.crear"]);
  await assertContractInScope(contractId, profile);

  const hasta = parseMes(optionalStr(formData.get("hasta")));
  if (!hasta) return { ok: false, error: "Elegí hasta qué mes está al día." };

  try {
    const { saldadas, parcialesSinTocar } = await withRetry(() =>
      prisma.$transaction((tx) => saldarLiquidacionesEnTx(tx, contractId, hasta))
    );
    console.log(
      `[saldarLiquidacionesContrato] contrato ${contractId} saldado hasta ${hasta.month}/${hasta.year} por ${profile.id}: ${saldadas} liquidaciones`
    );
    revalidatePath(`/backoffice/administraciones/${contractId}`);
    revalidatePath("/backoffice/administraciones");
    revalidatePath("/backoffice");
    const parciales =
      parcialesSinTocar > 0
        ? ` Quedaron ${parcialesSinTocar} sin tocar porque ya tienen un cobro parcial registrado: completalas desde la liquidación.`
        : "";
    return { ok: true, message: `Listo: ${saldadas} ${saldadas === 1 ? "liquidación saldada" : "liquidaciones saldadas"}.${parciales}` };
  } catch (err) {
    if (err instanceof Error && !(err instanceof Prisma.PrismaClientKnownRequestError)) {
      return { ok: false, error: err.message };
    }
    console.error("[saldarLiquidacionesContrato]", err);
    return { ok: false, error: "No se pudo guardar por un problema de conexión con la base. Probá de nuevo." };
  }
}

// "Corregir código" de la ficha del contrato. El código es de la UNIDAD
// (la propiedad), no del contrato, así que hay dos casos:
//
// - El código correcto ya existe en otra unidad (se cargó la misma
//   propiedad dos veces, o con un código inventado mientras Adinco no
//   lo generaba): el contrato pasa a esa unidad. Si la vieja queda sin
//   nada colgando (contratos, ventas, tasaciones) se borra, para no
//   dejar unidades basura en el buscador del alta.
// - No existe: se le cambia el código a la unidad, y con eso cambia en
//   todos sus contratos — si el código estaba mal, estaba mal para la
//   propiedad, no para un contrato en particular.
//
// Mismo criterio de permisos que saldar: es corregir una carga.
export async function corregirCodigoPropiedad(
  contractId: number,
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const profile = await requireAnyPermission(["administraciones.pagos", "administraciones.crear"]);
  await assertContractInScope(contractId, profile);

  const code = optionalStr(formData.get("propertyCode"))?.trim();
  if (!code) return { ok: false, error: "Escribí el código de propiedad correcto." };

  try {
    const message = await withRetry(() =>
      prisma.$transaction(async (tx) => {
        const contract = await tx.contract.findUniqueOrThrow({
          where: { id: contractId },
          select: { unitId: true, unit: { select: { propertyCode: true } } },
        });
        if (contract.unit.propertyCode === code) {
          throw new Error("La propiedad ya tiene ese código.");
        }

        const destino = await tx.unit.findUnique({ where: { propertyCode: code }, select: { id: true, address: true } });

        if (!destino) {
          await tx.unit.update({ where: { id: contract.unitId }, data: { propertyCode: code } });
          const otros = await tx.contract.count({ where: { unitId: contract.unitId, id: { not: contractId } } });
          return otros > 0
            ? `Código cambiado a ${code}. También se ve en los otros ${otros} contrato(s) de esta propiedad.`
            : `Código cambiado a ${code}.`;
        }

        await tx.contract.update({ where: { id: contractId }, data: { unitId: destino.id } });

        const vieja = await tx.unit.findUniqueOrThrow({
          where: { id: contract.unitId },
          select: { _count: { select: { contracts: true, sales: true, appraisals: true } } },
        });
        const quedoVacia = vieja._count.contracts + vieja._count.sales + vieja._count.appraisals === 0;
        if (quedoVacia) await tx.unit.delete({ where: { id: contract.unitId } });

        return `El contrato pasó a la propiedad ya cargada con código ${code} (${destino.address}).${
          quedoVacia ? " La unidad vieja quedó vacía y se eliminó." : ""
        }`;
      })
    );
    console.log(`[corregirCodigoPropiedad] contrato ${contractId} → código ${code} por ${profile.id}`);
    revalidatePath(`/backoffice/administraciones/${contractId}`);
    revalidatePath("/backoffice/administraciones");
    return { ok: true, message };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "Otra unidad tomó ese código recién. Probá de nuevo." };
    }
    if (err instanceof Error && !(err instanceof Prisma.PrismaClientKnownRequestError)) {
      return { ok: false, error: err.message };
    }
    console.error("[corregirCodigoPropiedad]", err);
    return { ok: false, error: "No se pudo guardar por un problema de conexión con la base. Probá de nuevo." };
  }
}

// "Corregir alquiler inicial" de la ficha del contrato, para un monto mal
// cargado en el alta. Solo ADMIN, igual que corregir el esquema: arregla
// un error de carga, no es parte de la operación diaria. Qué hace y
// cuándo no se puede: ver corregirAlquilerInicialEnTx.
export async function corregirAlquilerInicial(
  contractId: number,
  _prev: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const profile = await requireAdmin();

  try {
    const monto = new Prisma.Decimal(requiredDecimal(formData.get("rentAmount"), "Alquiler inicial"));
    if (monto.lte(0)) return { ok: false, error: "El alquiler tiene que ser mayor a cero." };

    const contract = await withRetry(() =>
      prisma.contract.findUniqueOrThrow({ where: { id: contractId }, select: { isAdministered: true, currency: true } })
    );
    if (!contract.isAdministered) {
      return { ok: false, error: "Este contrato no se administra: no tiene liquidaciones ni actualizaciones." };
    }

    const { revertidas } = await withRetry(() =>
      prisma.$transaction((tx) => corregirAlquilerInicialEnTx(tx, contractId, monto), { timeout: 30000, maxWait: 15000 })
    );
    console.log(
      `[corregirAlquilerInicial] contrato ${contractId} → ${monto.toString()} por ${profile.id}; ${revertidas} actualización(es) revertidas`
    );
    revalidatePath(`/backoffice/administraciones/${contractId}`);
    revalidatePath("/backoffice/administraciones");
    revalidatePath("/backoffice/administraciones/actualizaciones");

    const extra =
      revertidas > 0
        ? ` Se revirtieron ${revertidas} actualización(es): volvé a aplicarlas desde Actualizaciones para que se calculen sobre el valor correcto.`
        : "";
    return { ok: true, message: `Listo: el alquiler inicial quedó en ${contract.currency} ${monto.toString()}.${extra}` };
  } catch (err) {
    if (err instanceof Error && !(err instanceof Prisma.PrismaClientKnownRequestError)) {
      return { ok: false, error: err.message };
    }
    console.error("[corregirAlquilerInicial]", err);
    return { ok: false, error: "No se pudo guardar por un problema de conexión con la base. Probá de nuevo." };
  }
}
