import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";

// Métricas → Equipo: cuánto trabajo operativo hizo cada usuario en un
// período. Cuenta acciones (quién la hizo y cuándo), no resultados
// comerciales: eso es Pagos a agentes.
//
// Cortes de mes: las acciones guardan la hora exacta (sentAt, createdAt,
// appliedAt), así que el mes se corta en hora argentina (UTC-3) — una
// liquidación enviada el 31 a las 22 h cuenta en ese mes y no en el
// siguiente. El pago al propietario guarda una FECHA (medianoche UTC,
// como todo lo que sale del calendario): se corta en UTC.

const OFFSET_AR_MS = 3 * 3_600_000;

export function limitesArgentina(desde: Date, hasta: Date) {
  return { desde: new Date(desde.getTime() + OFFSET_AR_MS), hasta: new Date(hasta.getTime() + OFFSET_AR_MS) };
}

export type PorMoneda = Record<string, number>;

export interface FilaEquipo {
  profileId: string | null; // null = acciones anteriores a que se registrara quién
  nombre: string;
  activo: boolean;
  liquidacionesEnviadas: number;
  cobros: number;
  montoCobrado: PorMoneda;
  pagosPropietario: number;
  actualizaciones: number;
  contratosCargados: number;
  documentos: number;
}

function filaVacia(profileId: string | null, nombre: string, activo: boolean): FilaEquipo {
  return {
    profileId,
    nombre,
    activo,
    liquidacionesEnviadas: 0,
    cobros: 0,
    montoCobrado: {},
    pagosPropietario: 0,
    actualizaciones: 0,
    contratosCargados: 0,
    documentos: 0,
  };
}

export function totalDeFila(f: FilaEquipo): number {
  return f.liquidacionesEnviadas + f.cobros + f.pagosPropietario + f.actualizaciones + f.contratosCargados + f.documentos;
}

export async function getMetricasEquipo(desdeUtc: Date, hastaUtc: Date) {
  const ar = limitesArgentina(desdeUtc, hastaUtc);

  const [perfiles, enviadas, cobros, pagosProp, actualizaciones, contratos, documentos] = await withRetry(() =>
    Promise.all([
      prisma.profile.findMany({ select: { id: true, firstName: true, lastName: true, username: true, isActive: true } }),
      prisma.payment.groupBy({
        by: ["sentById"],
        where: { sentAt: { gte: ar.desde, lt: ar.hasta } },
        _count: { _all: true },
      }),
      prisma.paymentPartialPayment.findMany({
        where: { createdAt: { gte: ar.desde, lt: ar.hasta } },
        select: { createdById: true, amount: true, payment: { select: { currency: true } } },
      }),
      prisma.payment.groupBy({
        by: ["ownerPaidById"],
        where: { ownerPaidAt: { gte: desdeUtc, lt: hastaUtc } },
        _count: { _all: true },
      }),
      prisma.indexation.groupBy({
        by: ["appliedById"],
        where: { appliedAt: { gte: ar.desde, lt: ar.hasta } },
        _count: { _all: true },
      }),
      prisma.contract.groupBy({
        by: ["createdById"],
        where: { createdAt: { gte: ar.desde, lt: ar.hasta } },
        _count: { _all: true },
      }),
      prisma.contractDocument.groupBy({
        by: ["uploadedById"],
        where: { createdAt: { gte: ar.desde, lt: ar.hasta } },
        _count: { _all: true },
      }),
    ])
  );

  const filas = new Map<string, FilaEquipo>();
  for (const p of perfiles) {
    const nombre = [p.firstName, p.lastName].filter(Boolean).join(" ") || p.username;
    filas.set(p.id, filaVacia(p.id, nombre, p.isActive));
  }
  const sinDato = filaVacia(null, "Sin registrar quién", true);
  const fila = (id: string | null) => (id ? (filas.get(id) ?? sinDato) : sinDato);

  for (const g of enviadas) fila(g.sentById).liquidacionesEnviadas += g._count._all;
  for (const c of cobros) {
    const f = fila(c.createdById);
    f.cobros += 1;
    const moneda = c.payment.currency;
    f.montoCobrado[moneda] = (f.montoCobrado[moneda] ?? 0) + Number(c.amount);
  }
  for (const g of pagosProp) fila(g.ownerPaidById).pagosPropietario += g._count._all;
  for (const g of actualizaciones) fila(g.appliedById).actualizaciones += g._count._all;
  for (const g of contratos) fila(g.createdById).contratosCargados += g._count._all;
  for (const g of documentos) fila(g.uploadedById).documentos += g._count._all;

  // Activos siempre (aunque estén en cero: también es un dato); los
  // inactivos solo si hicieron algo en el período.
  const usuarios = [...filas.values()]
    .filter((f) => f.activo || totalDeFila(f) > 0)
    .sort((a, b) => totalDeFila(b) - totalDeFila(a) || a.nombre.localeCompare(b.nombre));

  return { usuarios, sinDato: totalDeFila(sinDato) > 0 ? sinDato : null };
}

export interface ItemActividad {
  fecha: Date;
  titulo: string;
  detalle?: string;
  href: string;
  monto?: { moneda: string; valor: number };
  // La fecha es un día de calendario (medianoche UTC), no un momento:
  // se muestra en UTC para que no aparezca un día antes.
  soloFecha?: boolean;
}

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const periodoLiq = (p: { periodMonth: number; periodYear: number }) => `${MESES[p.periodMonth - 1]} ${p.periodYear}`;
const hrefLiq = (p: { id: number; contractId: number }) => `/backoffice/administraciones/${p.contractId}/liquidaciones/${p.id}`;

// Detalle de un usuario: qué hizo, una lista por tipo de acción.
export async function getActividadDeUsuario(profileId: string, desdeUtc: Date, hastaUtc: Date) {
  const ar = limitesArgentina(desdeUtc, hastaUtc);
  const unidad = { select: { address: true } } as const;

  const [perfil, enviadas, cobros, pagosProp, actualizaciones, contratos, documentos] = await withRetry(() =>
    Promise.all([
      prisma.profile.findUnique({ where: { id: profileId }, select: { firstName: true, lastName: true, username: true } }),
      prisma.payment.findMany({
        where: { sentById: profileId, sentAt: { gte: ar.desde, lt: ar.hasta } },
        select: { id: true, contractId: true, periodMonth: true, periodYear: true, sentAt: true, contract: { select: { unit: unidad } } },
        orderBy: { sentAt: "desc" },
      }),
      prisma.paymentPartialPayment.findMany({
        where: { createdById: profileId, createdAt: { gte: ar.desde, lt: ar.hasta } },
        select: {
          createdAt: true,
          amount: true,
          method: true,
          payment: {
            select: { id: true, contractId: true, periodMonth: true, periodYear: true, currency: true, contract: { select: { unit: unidad } } },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.payment.findMany({
        where: { ownerPaidById: profileId, ownerPaidAt: { gte: desdeUtc, lt: hastaUtc } },
        select: { id: true, contractId: true, periodMonth: true, periodYear: true, ownerPaidAt: true, ownerPaymentMethod: true, contract: { select: { unit: unidad } } },
        orderBy: { ownerPaidAt: "desc" },
      }),
      prisma.indexation.findMany({
        where: { appliedById: profileId, appliedAt: { gte: ar.desde, lt: ar.hasta } },
        select: { contractId: true, appliedAt: true, percentage: true, automatic: true, contract: { select: { unit: unidad } } },
        orderBy: { appliedAt: "desc" },
      }),
      prisma.contract.findMany({
        where: { createdById: profileId, createdAt: { gte: ar.desde, lt: ar.hasta } },
        select: { id: true, createdAt: true, status: true, unit: unidad },
        orderBy: { createdAt: "desc" },
      }),
      prisma.contractDocument.findMany({
        where: { uploadedById: profileId, createdAt: { gte: ar.desde, lt: ar.hasta } },
        select: { contractId: true, createdAt: true, fileName: true, contract: { select: { unit: unidad } } },
        orderBy: { createdAt: "desc" },
      }),
    ])
  );
  if (!perfil) return null;

  const medio = (m: string | null) => (m === "EFECTIVO" ? "Efectivo" : m === "TRANSFERENCIA" ? "Transferencia" : undefined);

  const secciones: { titulo: string; items: ItemActividad[] }[] = [
    {
      titulo: "Liquidaciones enviadas",
      items: enviadas.map((p) => ({
        fecha: p.sentAt!,
        titulo: p.contract.unit.address,
        detalle: `Liquidación ${periodoLiq(p)}`,
        href: hrefLiq(p),
      })),
    },
    {
      titulo: "Cobros registrados",
      items: cobros.map((c) => ({
        fecha: c.createdAt,
        titulo: c.payment.contract.unit.address,
        detalle: [`Liquidación ${periodoLiq(c.payment)}`, medio(c.method)].filter(Boolean).join(" · "),
        href: hrefLiq(c.payment),
        monto: { moneda: c.payment.currency, valor: Number(c.amount) },
      })),
    },
    {
      titulo: "Pagos a propietarios",
      items: pagosProp.map((p) => ({
        fecha: p.ownerPaidAt!,
        soloFecha: true,
        titulo: p.contract.unit.address,
        detalle: [`Liquidación ${periodoLiq(p)}`, medio(p.ownerPaymentMethod)].filter(Boolean).join(" · "),
        href: hrefLiq(p),
      })),
    },
    {
      titulo: "Actualizaciones aplicadas",
      items: actualizaciones.map((a) => ({
        fecha: a.appliedAt,
        titulo: a.contract.unit.address,
        detalle: [a.percentage !== null ? `${Number(a.percentage)}%` : null, a.automatic ? "por índice" : null].filter(Boolean).join(" · ") || undefined,
        href: `/backoffice/administraciones/${a.contractId}`,
      })),
    },
    {
      titulo: "Contratos cargados",
      items: contratos.map((c) => ({
        fecha: c.createdAt,
        titulo: c.unit.address,
        detalle: c.status === "ANULADO" ? "Anulado" : undefined,
        href: `/backoffice/administraciones/${c.id}`,
      })),
    },
    {
      titulo: "Documentos subidos",
      items: documentos.map((d) => ({
        fecha: d.createdAt,
        titulo: d.contract.unit.address,
        detalle: d.fileName,
        href: `/backoffice/administraciones/${d.contractId}`,
      })),
    },
  ];

  return { nombre: [perfil.firstName, perfil.lastName].filter(Boolean).join(" ") || perfil.username, secciones };
}
