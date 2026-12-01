// Descarga de los valores de índice desde las fuentes oficiales y carga
// en IndexValue. Lo corren el cron diario (/api/indices) y el botón
// "Actualizar índices ahora" de Administraciones > Actualizaciones.
//
// Fuentes (ninguna pide clave):
// - ICL: API de estadísticas del BCRA, variable 40 ("Índice para
//   Contratos de Locación, base 30.6.20=1"), diario, 2 decimales. El
//   BCRA lo publica con días de anticipación.
// - IPC: nivel general nacional del INDEC, base dic-2016, vía la API de
//   series de datos.gob.ar. Hace falta el NIVEL del índice (no la
//   variación % con un decimal que publican otras APIs): con la
//   variación redondeada el acumulado de varios meses se desvía.
//
// Idempotente: se puede correr las veces que haga falta. Cada corrida
// vuelve a pedir una ventana hacia atrás desde el último valor guardado
// (por si la fuente corrigió algún dato) y solo escribe lo nuevo o lo
// que cambió.

import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { Prisma } from "@/generated/prisma/client";
import type { CodigoIndice } from "@/lib/indices";

const BCRA_ICL_URL = "https://api.bcra.gob.ar/estadisticas/v4.0/Monetarias/40";
const DATOS_GOB_SERIES_URL = "https://apis.datos.gob.ar/series/api/series/";
const IPC_SERIE_ID = "148.3_INIVELNAL_DICI_M_26";

interface Punto {
  fecha: string; // YYYY-MM-DD (IPC: día 1 del mes)
  valor: string;
}

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return res.json();
}

function punto(fecha: unknown, valor: unknown): Punto | null {
  if (typeof fecha !== "string" || !FECHA_RE.test(fecha)) return null;
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0) return null;
  return { fecha, valor: String(valor) };
}

async function descargarICL(desde: string): Promise<Punto[]> {
  const puntos: Punto[] = [];
  const limit = 1000;
  for (let offset = 0; offset < 100_000; offset += limit) {
    const json = (await getJson(`${BCRA_ICL_URL}?desde=${desde}&limit=${limit}&offset=${offset}`)) as {
      metadata?: { resultset?: { count?: number } };
      results?: { detalle?: { fecha?: unknown; valor?: unknown }[] }[];
    };
    const detalle = json.results?.[0]?.detalle;
    if (!Array.isArray(detalle)) throw new Error("Respuesta del BCRA con un formato inesperado");
    for (const r of detalle) {
      const p = punto(r.fecha, r.valor);
      if (p) puntos.push(p);
    }
    const total = json.metadata?.resultset?.count ?? 0;
    if (offset + limit >= total || detalle.length === 0) break;
  }
  return puntos;
}

async function descargarIPC(desde: string): Promise<Punto[]> {
  const url = `${DATOS_GOB_SERIES_URL}?ids=${IPC_SERIE_ID}&start_date=${desde}&limit=1000&format=json`;
  const json = (await getJson(url)) as { data?: unknown[] };
  if (!Array.isArray(json.data)) throw new Error("Respuesta de datos.gob.ar con un formato inesperado");
  const puntos: Punto[] = [];
  for (const fila of json.data) {
    if (!Array.isArray(fila)) continue;
    const p = punto(fila[0], fila[1]);
    // La serie es mensual y viene fechada el día 1: se asegura igual,
    // porque IndexValue del IPC se busca por el día 1 del mes.
    if (p && p.fecha.endsWith("-01")) puntos.push(p);
  }
  return puntos;
}

interface Fuente {
  codigo: CodigoIndice;
  nombre: string;
  origen: string;
  primeraFecha: string; // desde dónde se carga la primera vez
  ventanaDias: number; // cuánto se vuelve a pedir hacia atrás en cada corrida
  descargar: (desde: string) => Promise<Punto[]>;
}

const FUENTES: Fuente[] = [
  {
    codigo: "ICL",
    nombre: "Índice para Contratos de Locación (BCRA)",
    origen: "BCRA",
    primeraFecha: "2020-07-01",
    ventanaDias: 30,
    descargar: descargarICL,
  },
  {
    codigo: "IPC",
    nombre: "Índice de Precios al Consumidor (INDEC)",
    origen: "INDEC",
    primeraFecha: "2016-12-01",
    ventanaDias: 200,
    descargar: descargarIPC,
  },
];

export type ResumenCargaIndice =
  | { codigo: CodigoIndice; ok: true; nuevos: number; corregidos: number; ultimaFecha: string | null }
  | { codigo: CodigoIndice; ok: false; error: string };

const aFecha = (s: string) => new Date(`${s}T00:00:00.000Z`);

async function cargarFuente(f: Fuente): Promise<ResumenCargaIndice> {
  const indexType = await withRetry(() =>
    prisma.indexType.upsert({ where: { code: f.codigo }, update: {}, create: { code: f.codigo, name: f.nombre } })
  );

  const ultimo = await withRetry(() =>
    prisma.indexValue.findFirst({ where: { indexTypeId: indexType.id }, orderBy: { date: "desc" }, select: { date: true } })
  );
  let desde = f.primeraFecha;
  if (ultimo) {
    const d = new Date(ultimo.date);
    d.setUTCDate(d.getUTCDate() - f.ventanaDias);
    desde = d.toISOString().slice(0, 10);
  }

  const puntos = await f.descargar(desde);

  const existentes = await withRetry(() =>
    prisma.indexValue.findMany({
      where: { indexTypeId: indexType.id, date: { gte: aFecha(desde) } },
      select: { id: true, date: true, value: true },
    })
  );
  const porFecha = new Map(existentes.map((e) => [e.date.toISOString().slice(0, 10), e]));

  const nuevos = puntos.filter((p) => !porFecha.has(p.fecha));
  const corregidos = puntos.filter((p) => {
    const e = porFecha.get(p.fecha);
    return e && !new Prisma.Decimal(p.valor).equals(e.value);
  });

  if (nuevos.length > 0) {
    await withRetry(() =>
      prisma.indexValue.createMany({
        data: nuevos.map((p) => ({ indexTypeId: indexType.id, date: aFecha(p.fecha), value: p.valor, source: f.origen })),
        skipDuplicates: true,
      })
    );
  }
  // Las correcciones son raras (una fuente que revisa un dato): de a una.
  for (const p of corregidos) {
    const e = porFecha.get(p.fecha)!;
    await withRetry(() => prisma.indexValue.update({ where: { id: e.id }, data: { value: p.valor, source: f.origen } }));
  }

  const ultimaFecha = puntos.reduce<string | null>((max, p) => (max === null || p.fecha > max ? p.fecha : max), ultimo ? ultimo.date.toISOString().slice(0, 10) : null);
  return { codigo: f.codigo, ok: true, nuevos: nuevos.length, corregidos: corregidos.length, ultimaFecha };
}

// Cada fuente por separado: si una falla (API caída), la otra se carga
// igual y el error queda en el resumen.
export async function actualizarValoresIndices(): Promise<ResumenCargaIndice[]> {
  const resumen: ResumenCargaIndice[] = [];
  for (const f of FUENTES) {
    try {
      resumen.push(await cargarFuente(f));
    } catch (err) {
      console.error(`[indices] ${f.codigo}:`, err);
      resumen.push({ codigo: f.codigo, ok: false, error: err instanceof Error ? err.message : "Error desconocido" });
    }
  }
  return resumen;
}
