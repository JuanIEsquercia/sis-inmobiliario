// Cálculo de actualizaciones de alquiler por ICL e IPC. Módulo puro (sin
// base de datos): recibe fechas, montos y valores de índice, y devuelve
// el ajuste. Lo usan la pantalla de Actualizaciones, la acción que lo
// aplica (que recalcula en el servidor, nunca confía en lo que mostró la
// pantalla) y los tests de scripts/tests/reglas.test.ts.
//
// Reglas acordadas con la inmobiliaria:
//
// - Período: va del corte anterior del cronograma del contrato (o de su
//   inicio, en el primer ajuste) a la fecha de ajuste. Sale del
//   cronograma, nunca del día en que alguien aprieta el botón.
//
// - ICL (BCRA, diario): coeficiente = ICL(fecha de ajuste) / ICL(inicio
//   del período).
//
// - IPC (INDEC, mensual): se usan los índices PUBLICADOS antes de la
//   fecha de ajuste, no los del mes real — el INDEC publica el IPC de un
//   mes a mediados del siguiente, y una actualización no puede quedar
//   esperando un dato posterior a su vencimiento (seguridad jurídica del
//   contrato; uso y costumbre). Ejemplo: contrato que arranca en enero,
//   ajuste cuatrimestral en mayo → IPC de diciembre a marzo (publicados
//   de enero a abril). Con niveles del índice eso es:
//   coeficiente = nivel(mes de ajuste − 2) / nivel(mes de inicio − 2).
//   Una calculadora que use el mes real (enero a abril) va a dar otro
//   número: es una decisión de criterio, no un error de este cálculo.
//
// - Monto nuevo = monto actual × coeficiente con todos sus decimales,
//   redondeado a pesos enteros (mitad para arriba). El ajuste siguiente
//   parte de ese monto ya redondeado, el alquiler que efectivamente se
//   cobra, y no arrastra los centavos de ajustes anteriores. El % con 2
//   decimales es solo para mostrar.

import { addMonths } from "./meses";

export const INDICES_AUTOMATICOS = ["ICL", "IPC"] as const;
export type CodigoIndice = (typeof INDICES_AUTOMATICOS)[number];

export function esIndiceAutomatico(code: string | null | undefined): code is CodigoIndice {
  return code === "ICL" || code === "IPC";
}

// Prisma.Decimal, string o number — todo se pasa por toString().
export type Decimalish = string | number | { toString(): string };

export function inicioDelDiaUTC(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function mismoDia(a: Date, b: Date): boolean {
  return inicioDelDiaUTC(a).getTime() === inicioDelDiaUTC(b).getTime();
}

// Día 1 del mes de `d`, corrido `meses` meses.
export function primeroDelMes(d: Date, meses = 0): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + meses, 1));
}

// Inicio del período que termina en `fechaAjuste`. Se recorre el
// cronograma real desde el inicio del contrato (y no `fechaAjuste −
// frecuencia`) porque addMonths recorta fin de mes: un contrato del 31/1
// mensual ajusta el 28/2, y 28/2 − 1 mes daría 28/1 en vez de 31/1. Si la
// fecha no cae en el cronograma (se editó a mano), se usa la resta.
export function inicioDelPeriodo(startDate: Date, frecuenciaMeses: number, fechaAjuste: Date): Date {
  if (frecuenciaMeses <= 0) throw new Error("La frecuencia de actualización tiene que ser de al menos 1 mes.");
  const objetivo = inicioDelDiaUTC(fechaAjuste).getTime();
  for (let k = 1; k <= 1200; k++) {
    const corte = inicioDelDiaUTC(addMonths(startDate, k * frecuenciaMeses)).getTime();
    if (corte === objetivo) return inicioDelDiaUTC(addMonths(startDate, (k - 1) * frecuenciaMeses));
    if (corte > objetivo) break;
  }
  return inicioDelDiaUTC(addMonths(fechaAjuste, -frecuenciaMeses));
}

// Corte siguiente a `corte` en el cronograma del contrato — mismo
// criterio que inicioDelPeriodo (contar desde el inicio del contrato,
// para que un 31 no quede corrido a 28 para siempre después de febrero).
export function siguienteCorte(startDate: Date, frecuenciaMeses: number, corte: Date): Date {
  if (frecuenciaMeses <= 0) throw new Error("La frecuencia de actualización tiene que ser de al menos 1 mes.");
  const objetivo = inicioDelDiaUTC(corte).getTime();
  for (let k = 1; k <= 1200; k++) {
    const c = inicioDelDiaUTC(addMonths(startDate, k * frecuenciaMeses)).getTime();
    if (c === objetivo) return inicioDelDiaUTC(addMonths(startDate, (k + 1) * frecuenciaMeses));
    if (c > objetivo) break;
  }
  return inicioDelDiaUTC(addMonths(corte, frecuenciaMeses));
}

// Qué valores de índice hacen falta para un período. ICL: el día exacto.
// IPC: el día 1 del mes del índice (así se guardan en IndexValue).
export function fechasDeIndice(codigo: CodigoIndice, inicio: Date, fechaAjuste: Date): { base: Date; final: Date } {
  if (codigo === "ICL") return { base: inicioDelDiaUTC(inicio), final: inicioDelDiaUTC(fechaAjuste) };
  return { base: primeroDelMes(inicio, -2), final: primeroDelMes(fechaAjuste, -2) };
}

// Meses de IPC que entran en el ajuste (para mostrar "dic-25 a mar-26"):
// del mes siguiente a la base hasta el final, inclusive.
export function mesesIPCIncluidos(base: Date, final: Date): Date[] {
  const meses: Date[] = [];
  for (let m = primeroDelMes(base, 1); m.getTime() <= final.getTime(); m = primeroDelMes(m, 1)) meses.push(m);
  return meses;
}

// --- Aritmética exacta -------------------------------------------------
// Los valores llegan como decimales (ICL con 2, IPC con 4, montos con 2):
// se pasan a enteros escalados y se opera con BigInt, sin flotantes, para
// que el redondeo a pesos no dependa de un 109322,4999999.

const ESCALA = 10; // decimales con los que se representa cada valor

function aEntero(valor: Decimalish): bigint {
  const s = valor.toString().trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Valor numérico inválido: "${s}"`);
  const [, signo, ent, dec = ""] = m;
  const n = BigInt(ent + dec.padEnd(ESCALA, "0").slice(0, ESCALA));
  return signo ? -n : n;
}

// a / b redondeado al entero más cercano, mitad para arriba (b > 0).
function dividirRedondeando(a: bigint, b: bigint): bigint {
  const negativo = a < BigInt(0);
  const abs = negativo ? -a : a;
  const q = (abs * BigInt(2) + b) / (BigInt(2) * b);
  return negativo ? -q : q;
}

function conDecimales(n: bigint, decimales: number): string {
  const negativo = n < BigInt(0);
  const s = (negativo ? -n : n).toString().padStart(decimales + 1, "0");
  const ent = s.slice(0, s.length - decimales);
  const dec = decimales > 0 ? `.${s.slice(s.length - decimales)}` : "";
  return `${negativo ? "-" : ""}${ent}${dec}`;
}

export interface ResultadoAjuste {
  coeficiente: string; // 10 decimales, ej. "1.0932289895"
  porcentaje: string; // 2 decimales, ej. "9.32" (solo para mostrar)
  montoNuevo: string; // pesos enteros, ej. "109323"
}

export function calcularAjuste(montoActual: Decimalish, valorBase: Decimalish, valorFinal: Decimalish): ResultadoAjuste {
  const monto = aEntero(montoActual);
  const base = aEntero(valorBase);
  const final = aEntero(valorFinal);
  if (base <= BigInt(0) || final <= BigInt(0)) throw new Error("Los valores de índice tienen que ser positivos.");

  const unidad = BigInt(10) ** BigInt(ESCALA);
  // monto × final / base, llevado a pesos enteros: monto está escalado
  // por 10^ESCALA, así que se divide además por esa unidad.
  const montoNuevo = dividirRedondeando(monto * final, base * unidad);
  const coeficiente = dividirRedondeando(final * unidad, base);
  const porcentaje = dividirRedondeando((final - base) * BigInt(10000), base);

  return {
    coeficiente: conDecimales(coeficiente, ESCALA),
    porcentaje: conDecimales(porcentaje, 2),
    montoNuevo: montoNuevo.toString(),
  };
}

// --- Propuesta para un contrato ----------------------------------------

export interface ValorIndice {
  fecha: Date;
  valor: string;
}

export type PropuestaAjuste =
  | ({
      estado: "lista";
      codigo: CodigoIndice;
      inicioPeriodo: Date;
      fechaAjuste: Date;
      base: ValorIndice;
      final: ValorIndice;
    } & ResultadoAjuste)
  | {
      estado: "faltaIndice";
      codigo: CodigoIndice;
      inicioPeriodo: Date;
      fechaAjuste: Date;
      faltan: Date[];
    };

export function proponerAjuste(params: {
  codigo: CodigoIndice;
  startDate: Date;
  frecuenciaMeses: number;
  fechaAjuste: Date;
  montoActual: Decimalish;
  // Valor del índice en una fecha (día exacto para ICL, día 1 del mes
  // para IPC), o undefined si todavía no está cargado/publicado.
  valorEn: (fecha: Date) => Decimalish | undefined;
}): PropuestaAjuste {
  const { codigo, startDate, frecuenciaMeses, montoActual, valorEn } = params;
  const fechaAjuste = inicioDelDiaUTC(params.fechaAjuste);
  const inicioPeriodo = inicioDelPeriodo(startDate, frecuenciaMeses, fechaAjuste);
  const fechas = fechasDeIndice(codigo, inicioPeriodo, fechaAjuste);

  const vBase = valorEn(fechas.base);
  const vFinal = valorEn(fechas.final);
  if (vBase === undefined || vFinal === undefined) {
    const faltan = [vBase === undefined ? fechas.base : null, vFinal === undefined ? fechas.final : null].filter(
      (f): f is Date => f !== null
    );
    return { estado: "faltaIndice", codigo, inicioPeriodo, fechaAjuste, faltan };
  }

  return {
    estado: "lista",
    codigo,
    inicioPeriodo,
    fechaAjuste,
    base: { fecha: fechas.base, valor: vBase.toString() },
    final: { fecha: fechas.final, valor: vFinal.toString() },
    ...calcularAjuste(montoActual, vBase, vFinal),
  };
}

// Clave estable de una fecha para buscar valores en un Map ("2026-05-01").
export function claveFecha(d: Date): string {
  return inicioDelDiaUTC(d).toISOString().slice(0, 10);
}
