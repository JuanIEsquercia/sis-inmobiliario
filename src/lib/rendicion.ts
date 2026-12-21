// Rendición de cuentas al propietario: qué pasó en un mes con los
// alquileres que le administramos (ver docs/plan-rendiciones.md).
//
// Toma las liquidaciones del PERÍODO (no los cobros del mes): la de
// diciembre son las liquidaciones de diciembre, se hayan cobrado cuando
// se hayan cobrado. Lo no cobrado sale como impago o parcial.
//
// Por cada liquidación:
//   - Comisión: % sobre el alquiler (nunca sobre expensas ni servicios),
//     y solo cuando la liquidación está cobrada completa — el mismo
//     criterio con que el sistema la reconoce en Caja.
//   - A girar: lo que entró a la inmobiliaria menos la comisión, si
//     todavía no se le giró. Un cobro sin registrar a quién entró se
//     toma como que entró acá (igual que ownerSettlement): mejor ofrecer
//     un giro de más que esconder uno que falta.
//   - Comisión a cobrar: si el inquilino le pagó directo al propietario,
//     la comisión la tiene él y nos la debe, hasta que se confirma.
//   - Resultado = a girar − comisión a cobrar: positivo, le giramos;
//     negativo, nos debe.
//
// Módulo puro (sin base de datos): lo usan la pantalla de rendiciones y
// las pruebas de scripts/tests/reglas.test.ts.

export interface LiquidacionParaRendir {
  contractId: number;
  /** null: el contrato no tiene liquidación para ese período. */
  paymentId: number | null;
  unidad: string;
  direccion: string;
  inquilino: string;
  titular: string;
  feePercent: number;
  currency: string;
  status: "PENDIENTE" | "ENVIADA" | "PARCIAL" | "PAGADO" | "ATRASADO" | null;
  saldadaPreSistema: boolean;
  items: { concepto: string; monto: number | null; esAlquiler: boolean }[];
  cobros: { monto: number; recibio: "INMOBILIARIA" | "PROPIETARIO" | null }[];
  /** La comisión ya entró a Caja (se retuvo o se confirmó el cobro). */
  comisionCobrada: boolean;
  /** Ya se le giró el neto al propietario (Payment.ownerPaidAt). */
  giradoAlPropietario: boolean;
}

export type EstadoFila = "cobrado" | "parcial" | "impago" | "sin-liquidacion" | "pre-sistema";

export interface FilaRendicion extends LiquidacionParaRendir {
  estado: EstadoFila;
  total: number;
  cobrado: number;
  saldoImpago: number;
  alquiler: number;
  comision: number;
  descuentos: { concepto: string; monto: number }[];
  recibioInmobiliaria: number;
  recibioPropietario: number;
  sinRegistrar: number;
  aGirar: number;
  comisionACobrar: number;
}

export interface TotalesRendicion {
  liquidado: number;
  cobrado: number;
  impago: number;
  comision: number;
  aGirar: number;
  comisionACobrar: number;
  /** Positivo: le giramos. Negativo: nos debe. */
  resultado: number;
}

export interface Rendicion {
  filas: FilaRendicion[];
  porTitular: { titular: string; filas: FilaRendicion[]; totales: TotalesRendicion }[];
  totales: TotalesRendicion;
  monedas: string[];
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export function filaDeRendicion(l: LiquidacionParaRendir): FilaRendicion {
  const montos = l.items.map((i) => i.monto ?? 0);
  const total = redondear(montos.reduce((s, m) => s + m, 0));
  const alquiler = l.items.find((i) => i.esAlquiler)?.monto ?? 0;
  const descuentos = l.items.filter((i) => (i.monto ?? 0) < 0).map((i) => ({ concepto: i.concepto, monto: i.monto! }));

  let recibioInmobiliaria = 0;
  let recibioPropietario = 0;
  let sinRegistrar = 0;
  for (const c of l.cobros) {
    if (c.recibio === "INMOBILIARIA") recibioInmobiliaria += c.monto;
    else if (c.recibio === "PROPIETARIO") recibioPropietario += c.monto;
    else sinRegistrar += c.monto;
  }
  const cobrado = redondear(recibioInmobiliaria + recibioPropietario + sinRegistrar);

  const base = {
    ...l,
    total,
    cobrado,
    alquiler,
    descuentos,
    recibioInmobiliaria,
    recibioPropietario,
    sinRegistrar,
  };

  if (l.paymentId === null) {
    return { ...base, estado: "sin-liquidacion", saldoImpago: 0, comision: 0, aGirar: 0, comisionACobrar: 0 };
  }
  // Se cobró por fuera, antes de cargar el contrato: no hay plata que
  // rendir por el sistema.
  if (l.saldadaPreSistema) {
    return { ...base, estado: "pre-sistema", saldoImpago: 0, comision: 0, aGirar: 0, comisionACobrar: 0 };
  }

  const pagada = l.status === "PAGADO";
  const estado: EstadoFila = pagada ? "cobrado" : cobrado > 0 ? "parcial" : "impago";
  const comision = pagada ? redondear(alquiler * (l.feePercent / 100)) : 0;
  const enLaInmobiliaria = recibioInmobiliaria + sinRegistrar;
  const aGirar = l.giradoAlPropietario ? 0 : redondear(Math.max(0, enLaInmobiliaria - comision));
  // Si entró acá, la comisión se retuvo; si entró al propietario, nos la
  // debe hasta que se confirma que la pagó.
  const comisionACobrar = pagada && !l.comisionCobrada ? redondear(Math.max(0, comision - enLaInmobiliaria)) : 0;

  return {
    ...base,
    estado,
    saldoImpago: redondear(Math.max(0, total - cobrado)),
    comision,
    aGirar,
    comisionACobrar,
  };
}

function totalizar(filas: FilaRendicion[]): TotalesRendicion {
  const suma = (f: (x: FilaRendicion) => number) => redondear(filas.reduce((s, x) => s + f(x), 0));
  const cuenta = (x: FilaRendicion) => x.estado !== "sin-liquidacion" && x.estado !== "pre-sistema";
  const aGirar = suma((x) => x.aGirar);
  const comisionACobrar = suma((x) => x.comisionACobrar);
  return {
    liquidado: suma((x) => (cuenta(x) ? x.total : 0)),
    cobrado: suma((x) => (cuenta(x) ? x.cobrado : 0)),
    impago: suma((x) => x.saldoImpago),
    comision: suma((x) => x.comision),
    aGirar,
    comisionACobrar,
    resultado: redondear(aGirar - comisionACobrar),
  };
}

export function armarRendicion(liquidaciones: LiquidacionParaRendir[]): Rendicion {
  const filas = liquidaciones.map(filaDeRendicion);
  const titulares = [...new Set(filas.map((f) => f.titular))].sort((a, b) => a.localeCompare(b, "es"));
  return {
    filas,
    porTitular: titulares.map((titular) => {
      const deEse = filas.filter((f) => f.titular === titular).sort((a, b) => a.unidad.localeCompare(b.unidad, "es", { numeric: true }));
      return { titular, filas: deEse, totales: totalizar(deEse) };
    }),
    totales: totalizar(filas),
    monedas: [...new Set(filas.map((f) => f.currency))],
  };
}
