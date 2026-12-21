// Imputación de pagos del inquilino, como en un contrato de locación:
// mientras haya un mes anterior sin pagar, lo que entra se toma primero
// a cuenta de esa deuda (la más vieja primero), y recién con lo que
// sobra se paga el mes siguiente. Por lo mismo, no se le liquida (envía)
// un mes nuevo al inquilino si arrastra deuda de uno anterior.
//
// Funciones puras: no tocan la base (ver scripts/tests/reglas.test.ts).

export interface LiquidacionDeContrato {
  id: number;
  periodYear: number;
  periodMonth: number;
  status: "PENDIENTE" | "ENVIADA" | "PARCIAL" | "PAGADO" | "ATRASADO";
  saldadaPreSistema: boolean;
  total: number;
  cobrado: number;
}

export interface DeudaAnterior extends LiquidacionDeContrato {
  saldo: number;
}

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export const nombrePeriodo = (l: { periodYear: number; periodMonth: number }) =>
  `${MESES[l.periodMonth - 1]} ${l.periodYear}`;

const orden = (l: { periodYear: number; periodMonth: number }) => l.periodYear * 12 + l.periodMonth;

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

// Los meses anteriores a `ref` que el inquilino todavía debe, del más
// viejo al más nuevo. Cuenta como deuda una liquidación que no está
// pagada: con saldo, o que todavía ni se le envió (un mes sin liquidar
// tampoco está pagado). Quedan afuera las saldadas antes del sistema.
export function deudasAnteriores(
  liquidaciones: LiquidacionDeContrato[],
  ref: { periodYear: number; periodMonth: number }
): DeudaAnterior[] {
  return liquidaciones
    .filter((l) => orden(l) < orden(ref) && l.status !== "PAGADO" && !l.saldadaPreSistema)
    .map((l) => ({ ...l, saldo: Math.max(0, l.total - l.cobrado) }))
    .filter((l) => l.saldo > 0 || l.status === "PENDIENTE")
    .sort((a, b) => orden(a) - orden(b));
}

export function describirDeudas(deudas: DeudaAnterior[]): string {
  return deudas
    .map((d) => `${nombrePeriodo(d)} (${d.status === "PENDIENTE" ? "sin enviar al inquilino" : `debe ${fmt(d.saldo)}`})`)
    .join(", ");
}

// Por qué no se puede enviar este mes, o null si se puede.
export function motivoNoEnviar(deudas: DeudaAnterior[], ref: { periodYear: number; periodMonth: number }): string | null {
  if (deudas.length === 0) return null;
  return `No se puede liquidar ${nombrePeriodo(ref)} mientras el inquilino deba meses anteriores: ${describirDeudas(deudas)}. Primero hay que cobrar esa deuda.`;
}

// Reparte un cobro: primero a las deudas anteriores (la más vieja
// primero), y lo que sobra al mes en el que se registró. Si un mes
// anterior todavía no se le envió al inquilino, no se puede imputar ahí
// (sus montos pueden no estar completos): hay que enviarlo primero.
export function imputarCobro(
  deudas: DeudaAnterior[],
  destino: { id: number; periodYear: number; periodMonth: number },
  monto: number
): { paymentId: number; monto: number }[] {
  const sinEnviar = deudas.filter((d) => d.status === "PENDIENTE");
  if (sinEnviar.length > 0) {
    throw new Error(
      `El inquilino debe ${sinEnviar.map(nombrePeriodo).join(", ")}, que todavía no se le envió. ` +
        `Cargá y enviá esa liquidación: el pago se imputa primero a la deuda más vieja.`
    );
  }
  const partes: { paymentId: number; monto: number }[] = [];
  let resto = monto;
  for (const d of deudas) {
    if (resto <= 0) break;
    const aplicado = Math.min(resto, d.saldo);
    partes.push({ paymentId: d.id, monto: redondear(aplicado) });
    resto = redondear(resto - aplicado);
  }
  if (resto > 0) partes.push({ paymentId: destino.id, monto: resto });
  return partes;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
