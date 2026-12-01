// Consultas del tablero de métricas del sitio (/backoffice/metricas).
// Lee SiteEvent (lo que registra /api/eventos) y lo cruza con el
// inventario (Listing) y los pedidos del formulario (Pedido).
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { DISPOSITIVOS, ORIGENES, SISTEMAS, type Dispositivo, type Origen, type Sistema } from "@/lib/eventos";
import { ZONA, type Periodo } from "@/lib/metricas-periodo";

export { resolverPeriodo, type Periodo } from "@/lib/metricas-periodo";

export interface FilaDispositivo<K extends string> {
  clave: K;
  visitas: number;
  whatsapp: number;
  formulario: number;
}

// Arma una fila por valor (dispositivo o sistema) sumando visitas,
// clics a WhatsApp y formularios. Los valores sin ningún evento no van.
function desglosar<K extends string>(
  filas: { type: string; device: string; os: string | null; _count: { _all: number } }[],
  claveDe: (f: { device: string; os: string | null }) => string,
  valores: readonly K[]
): FilaDispositivo<K>[] {
  return valores
    .map((clave) => {
      const suma = (tipo: string) =>
        filas.filter((f) => f.type === tipo && claveDe(f) === clave).reduce((t, f) => t + f._count._all, 0);
      return { clave, visitas: suma("VISITA"), whatsapp: suma("CLIC_WHATSAPP"), formulario: suma("CONTACTO") };
    })
    .filter((f) => f.visitas + f.whatsapp + f.formulario > 0)
    .sort((a, b) => b.visitas - a.visitas || b.whatsapp + b.formulario - (a.whatsapp + a.formulario));
}


export interface FilaPropiedad {
  id: number;
  code: string | null;
  title: string;
  propertyType: string;
  operationType: string;
  city: string | null;
  isActive: boolean;
  vistas: number;
  consultas: number;
  compartidas: number;
}

export interface CombinacionBuscada {
  operacion: string | null;
  tipo: string | null;
  ciudad: string | null;
  busquedas: number;
  sinResultados: number;
  stock: number;
}

export interface Metricas {
  visitas: number;
  busquedas: number;
  vistasFicha: number;
  clicsWhatsapp: number;
  compartidas: number;
  pedidosWeb: number;
  // Visitas que terminaron en WhatsApp o formulario, sobre el total.
  visitasConConsulta: number;
  masVistas: FilaPropiedad[];
  sinVistas: { total: number; muestra: { id: number; code: string | null; title: string; propertyType: string; operationType: string; city: string | null }[] };
  combinaciones: CombinacionBuscada[];
  dormitorios: { valor: string; busquedas: number }[];
  precios: { operacion: string | null; precioMin: string | null; precioMax: string | null; busquedas: number }[];
  calles: { texto: string; busquedas: number; sinResultados: number }[];
  codigos: { busquedas: number; sinResultados: number };
  sinResultados: { filtros: Record<string, string>; busquedas: number }[];
  origenes: { origen: Origen; visitas: number }[];
  // Visitas y consultas por dispositivo y por sistema, de mayor a menor.
  dispositivos: FilaDispositivo<Dispositivo>[];
  sistemas: FilaDispositivo<Sistema>[];
  serie: { dia: string; visitas: number; busquedas: number; consultas: number }[];
}

export async function obtenerMetricas(periodo: Periodo): Promise<Metricas> {
  const rango = { gte: periodo.desde, lt: periodo.hasta };
  const { desde, hasta } = periodo;

  const [
    porTipo,
    pedidosWeb,
    conConsulta,
    topVistas,
    combinacionesRaw,
    stockRaw,
    dormitoriosRaw,
    preciosRaw,
    callesRaw,
    codigosRaw,
    sinResultadosRaw,
    origenesRaw,
    dispositivosRaw,
    serieRaw,
    sinVistasTotal,
    sinVistasMuestra,
  ] = await withRetry(() =>
    Promise.all([
      prisma.siteEvent.groupBy({ by: ["type"], where: { createdAt: rango }, _count: { _all: true } }),
      prisma.pedido.count({ where: { creadoPorId: null, createdAt: rango } }),
      prisma.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(DISTINCT "visitId") AS n FROM "SiteEvent"
        WHERE "type" IN ('CLIC_WHATSAPP', 'CONTACTO') AND "createdAt" >= ${desde} AND "createdAt" < ${hasta}`,
      prisma.siteEvent.groupBy({
        by: ["listingId"],
        where: { type: "VISTA_FICHA", createdAt: rango, listingId: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { listingId: "desc" } },
        take: 10,
      }),
      prisma.$queryRaw<{ operacion: string | null; tipo: string | null; ciudad: string | null; n: bigint; vacias: bigint }[]>`
        SELECT "filters"->>'operacion' AS operacion, "filters"->>'tipo' AS tipo, "filters"->>'ciudad' AS ciudad,
               COUNT(*) AS n, COUNT(*) FILTER (WHERE "resultsCount" = 0) AS vacias
        FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "createdAt" >= ${desde} AND "createdAt" < ${hasta}
          AND ("filters" ? 'operacion' OR "filters" ? 'tipo' OR "filters" ? 'ciudad')
        GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 15`,
      prisma.listing.groupBy({
        by: ["operationType", "propertyType", "city"],
        where: { isActive: true },
        _count: { _all: true },
      }),
      prisma.$queryRaw<{ valor: string; n: bigint }[]>`
        SELECT "filters"->>'dormitorios' AS valor, COUNT(*) AS n FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "createdAt" >= ${desde} AND "createdAt" < ${hasta} AND "filters" ? 'dormitorios'
        GROUP BY 1 ORDER BY n DESC LIMIT 8`,
      prisma.$queryRaw<{ operacion: string | null; precioMin: string | null; precioMax: string | null; n: bigint }[]>`
        SELECT "filters"->>'operacion' AS operacion, "filters"->>'precioMin' AS "precioMin", "filters"->>'precioMax' AS "precioMax", COUNT(*) AS n
        FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "createdAt" >= ${desde} AND "createdAt" < ${hasta}
          AND ("filters" ? 'precioMin' OR "filters" ? 'precioMax')
        GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 10`,
      prisma.$queryRaw<{ texto: string; n: bigint; vacias: bigint }[]>`
        SELECT LOWER(TRIM("filters"->>'calle')) AS texto, COUNT(*) AS n, COUNT(*) FILTER (WHERE "resultsCount" = 0) AS vacias
        FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "createdAt" >= ${desde} AND "createdAt" < ${hasta} AND "filters" ? 'calle'
        GROUP BY 1 ORDER BY n DESC LIMIT 15`,
      prisma.$queryRaw<{ n: bigint; vacias: bigint }[]>`
        SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE "resultsCount" = 0) AS vacias FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "createdAt" >= ${desde} AND "createdAt" < ${hasta} AND "filters" ? 'codigo'`,
      prisma.$queryRaw<{ filtros: Record<string, string>; n: bigint }[]>`
        SELECT "filters" AS filtros, COUNT(*) AS n FROM "SiteEvent"
        WHERE "type" = 'BUSQUEDA' AND "resultsCount" = 0 AND "createdAt" >= ${desde} AND "createdAt" < ${hasta}
          AND NOT ("filters" ? 'codigo')
        GROUP BY 1 ORDER BY n DESC LIMIT 15`,
      prisma.siteEvent.groupBy({ by: ["origin"], where: { type: "VISITA", createdAt: rango }, _count: { _all: true } }),
      prisma.siteEvent.groupBy({
        by: ["type", "device", "os"],
        where: { type: { in: ["VISITA", "CLIC_WHATSAPP", "CONTACTO"] }, createdAt: rango },
        _count: { _all: true },
      }),
      prisma.$queryRaw<{ dia: string; visitas: bigint; busquedas: bigint; consultas: bigint }[]>`
        SELECT TO_CHAR(("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${ZONA})::date, 'YYYY-MM-DD') AS dia,
               COUNT(*) FILTER (WHERE "type" = 'VISITA') AS visitas,
               COUNT(*) FILTER (WHERE "type" = 'BUSQUEDA') AS busquedas,
               COUNT(*) FILTER (WHERE "type" IN ('CLIC_WHATSAPP', 'CONTACTO')) AS consultas
        FROM "SiteEvent"
        WHERE "createdAt" >= ${desde} AND "createdAt" < ${hasta}
        GROUP BY 1`,
      prisma.listing.count({
        where: { isActive: true, siteEvents: { none: { type: "VISTA_FICHA", createdAt: rango } } },
      }),
      prisma.listing.findMany({
        where: { isActive: true, siteEvents: { none: { type: "VISTA_FICHA", createdAt: rango } } },
        select: { id: true, code: true, title: true, propertyType: true, operationType: true, city: true },
        orderBy: { sourceUpdatedAt: "asc" },
        take: 20,
      }),
    ])
  );

  const cuenta = (tipo: string) => porTipo.find((p) => p.type === tipo)?._count._all ?? 0;

  // Detalle de las más vistas: datos de la propiedad, consultas y
  // compartidas de esas mismas propiedades.
  const idsTop = topVistas.map((t) => t.listingId!).filter(Boolean);
  const [listingsTop, interaccionesTop] = idsTop.length
    ? await withRetry(() =>
        Promise.all([
          prisma.listing.findMany({
            where: { id: { in: idsTop } },
            select: { id: true, code: true, title: true, propertyType: true, operationType: true, city: true, isActive: true },
          }),
          prisma.siteEvent.groupBy({
            by: ["listingId", "type"],
            where: { listingId: { in: idsTop }, type: { in: ["CLIC_WHATSAPP", "COMPARTIR"] }, createdAt: rango },
            _count: { _all: true },
          }),
        ])
      )
    : [[], []];

  const masVistas: FilaPropiedad[] = topVistas.flatMap((t) => {
    const l = listingsTop.find((x) => x.id === t.listingId);
    if (!l) return [];
    const de = (tipo: string) =>
      interaccionesTop.find((i) => i.listingId === l.id && i.type === tipo)?._count._all ?? 0;
    return [{ ...l, vistas: t._count._all, consultas: de("CLIC_WHATSAPP"), compartidas: de("COMPARTIR") }];
  });

  // Demanda contra oferta: para cada combinación buscada, cuántas
  // publicadas hay que la cumplan (un filtro vacío acepta cualquiera).
  const combinaciones: CombinacionBuscada[] = combinacionesRaw.map((c) => ({
    operacion: c.operacion,
    tipo: c.tipo,
    ciudad: c.ciudad,
    busquedas: Number(c.n),
    sinResultados: Number(c.vacias),
    stock: stockRaw
      .filter(
        (s) =>
          (!c.operacion || s.operationType === c.operacion) &&
          (!c.tipo || s.propertyType === c.tipo) &&
          (!c.ciudad || s.city === c.ciudad)
      )
      .reduce((total, s) => total + s._count._all, 0),
  }));

  const porDia = new Map(serieRaw.map((s) => [s.dia, s]));
  const origenes = ORIGENES.map((origen) => ({
    origen,
    visitas: origenesRaw.find((o) => o.origin === origen)?._count._all ?? 0,
  }))
    .filter((o) => o.visitas > 0)
    .sort((a, b) => b.visitas - a.visitas);

  return {
    visitas: cuenta("VISITA"),
    busquedas: cuenta("BUSQUEDA"),
    vistasFicha: cuenta("VISTA_FICHA"),
    clicsWhatsapp: cuenta("CLIC_WHATSAPP"),
    compartidas: cuenta("COMPARTIR"),
    pedidosWeb,
    visitasConConsulta: Number(conConsulta[0]?.n ?? 0),
    masVistas,
    sinVistas: { total: sinVistasTotal, muestra: sinVistasMuestra },
    combinaciones,
    dormitorios: dormitoriosRaw.map((d) => ({ valor: d.valor, busquedas: Number(d.n) })),
    precios: preciosRaw.map((p) => ({ operacion: p.operacion, precioMin: p.precioMin, precioMax: p.precioMax, busquedas: Number(p.n) })),
    calles: callesRaw.map((c) => ({ texto: c.texto, busquedas: Number(c.n), sinResultados: Number(c.vacias) })),
    codigos: { busquedas: Number(codigosRaw[0]?.n ?? 0), sinResultados: Number(codigosRaw[0]?.vacias ?? 0) },
    sinResultados: sinResultadosRaw.map((s) => ({ filtros: s.filtros, busquedas: Number(s.n) })),
    origenes,
    dispositivos: desglosar(dispositivosRaw, (d) => d.device, DISPOSITIVOS),
    sistemas: desglosar(dispositivosRaw, (d) => d.os ?? "otro", SISTEMAS),
    serie: periodo.dias.map((dia) => {
      const s = porDia.get(dia);
      return {
        dia,
        visitas: Number(s?.visitas ?? 0),
        busquedas: Number(s?.busquedas ?? 0),
        consultas: Number(s?.consultas ?? 0),
      };
    }),
  };
}
