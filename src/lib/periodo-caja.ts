// Período de Caja (mensual, semestral o anual) a partir de los
// parámetros de la URL. Funciones puras, sin base de datos: las usa
// Egresos para filtrar y agrupar los gastos, con los mismos cortes que
// el Consolidado (meses calendario en UTC), así los totales de una y
// otra pantalla dan lo mismo para el mismo período.

export type VistaPeriodo = "mensual" | "semestral" | "anual";

export interface MesDelPeriodo {
  anio: number;
  mes: number; // 1..12
}

export interface Periodo {
  vista: VistaPeriodo;
  anio: number;
  mes: number; // en mensual, el mes elegido; si no, el primero del período
  semestre: 1 | 2;
  desde: Date; // inclusive
  hasta: Date; // exclusive
  meses: MesDelPeriodo[];
  etiqueta: string;
}

const NOMBRES_MES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function enteroEntre(valor: string | undefined, min: number, max: number): number | null {
  if (!valor || !/^\d+$/.test(valor)) return null;
  const n = Number(valor);
  return n >= min && n <= max ? n : null;
}

export function resolverPeriodo(
  sp: { vista?: string; mes?: string; anio?: string; semestre?: string },
  ahora: Date
): Periodo {
  const vista: VistaPeriodo = sp.vista === "semestral" || sp.vista === "anual" ? sp.vista : "mensual";
  const anio = enteroEntre(sp.anio, 2000, 2100) ?? ahora.getUTCFullYear();
  const mesActual = ahora.getUTCMonth() + 1;
  const mesElegido = enteroEntre(sp.mes, 1, 12) ?? mesActual;
  const semestre: 1 | 2 =
    sp.semestre === "1" ? 1 : sp.semestre === "2" ? 2 : mesElegido > 6 ? 2 : 1;

  const mesInicio = vista === "mensual" ? mesElegido : vista === "semestral" ? (semestre === 1 ? 1 : 7) : 1;
  const cantidad = vista === "mensual" ? 1 : vista === "semestral" ? 6 : 12;

  const meses = Array.from({ length: cantidad }, (_, i) => ({ anio, mes: mesInicio + i }));
  const etiqueta =
    vista === "mensual"
      ? `${NOMBRES_MES[mesElegido - 1]} ${anio}`
      : vista === "semestral"
        ? `${semestre === 1 ? "1er" : "2do"} semestre ${anio}`
        : `Año ${anio}`;

  return {
    vista,
    anio,
    mes: mesInicio,
    semestre,
    desde: new Date(Date.UTC(anio, mesInicio - 1, 1)),
    hasta: new Date(Date.UTC(anio, mesInicio - 1 + cantidad, 1)),
    meses,
    etiqueta,
  };
}

// Querystring del período (sin "?"), para armar links que lo conserven
// al cambiar de categoría, o que cambien solo una parte.
export function paramsDePeriodo(
  p: Pick<Periodo, "vista" | "anio" | "mes" | "semestre">,
  extra?: Record<string, string | number | undefined>
): string {
  const params = new URLSearchParams({ vista: p.vista, anio: String(p.anio) });
  if (p.vista === "mensual") params.set("mes", String(p.mes));
  if (p.vista === "semestral") params.set("semestre", String(p.semestre));
  for (const [k, v] of Object.entries(extra ?? {})) if (v !== undefined && v !== "") params.set(k, String(v));
  return params.toString();
}

export function claveMes(d: Date): string {
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
}

// Suma montos por (clave, moneda). Devuelve Map<clave, Map<moneda, total>>.
export function sumarPor<T>(
  items: T[],
  clave: (item: T) => string,
  moneda: (item: T) => string,
  monto: (item: T) => number
): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const it of items) {
    const k = clave(it);
    const c = moneda(it);
    let porMoneda = out.get(k);
    if (!porMoneda) out.set(k, (porMoneda = new Map()));
    porMoneda.set(c, (porMoneda.get(c) ?? 0) + monto(it));
  }
  return out;
}
