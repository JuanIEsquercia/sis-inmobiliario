import { publicAddress } from "@/lib/format";

// Marcadores en la descripción de una propiedad: "Valor: {precio}" se
// muestra con el precio que tiene la ficha en ese momento. Así, cuando
// cambia el precio (por ejemplo una alquilada que vuelve a estar
// disponible con otro valor), la descripción no queda con el número
// viejo: el precio se carga una sola vez, en su campo.
//
// En la base se guarda el texto con el marcador; el reemplazo se hace al
// mostrarlo (sitio, buscadores, backoffice). Módulo puro: lo usan las
// pantallas, los scripts y las pruebas de scripts/tests/reglas.test.ts.

export interface DatosParaDescripcion {
  priceAmount: unknown;
  priceCurrency: string | null;
  priceRaw: string | null;
  hidePrice?: boolean;
  expenses?: unknown;
  expensesApproximate?: boolean;
  address: string | null;
  addressName?: string | null;
  addressNumber?: string | null;
  showExactAddress?: boolean;
}

export type Marcador = "precio" | "expensas" | "direccion";

export const MARCADORES: { nombre: Marcador; texto: string; ayuda: string }[] = [
  { nombre: "precio", texto: "{precio}", ayuda: "El precio de la ficha, con su moneda" },
  { nombre: "expensas", texto: "{expensas}", ayuda: "Las expensas de la ficha" },
  { nombre: "direccion", texto: "{direccion}", ayuda: "La dirección, como se publica en el sitio" },
];

const MILES = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Precio como se escribe en las descripciones: "$450.000" en pesos y
// "USD 47.000" en dólares.
export function precioEnTexto(d: DatosParaDescripcion): string {
  if (d.hidePrice) return "Consultar";
  const monto = numero(d.priceAmount);
  if (monto === null) return d.priceRaw && d.priceRaw !== "Consultar precio" ? d.priceRaw : "Consultar";
  const moneda = (d.priceCurrency ?? "").toUpperCase();
  if (moneda === "ARS" || moneda === "") return `$${MILES.format(monto)}`;
  return `${moneda} ${MILES.format(monto)}`;
}

export function expensasEnTexto(d: DatosParaDescripcion): string {
  const monto = numero(d.expenses);
  if (monto === null) return "Consultar";
  return `$${MILES.format(monto)}${d.expensesApproximate ? " aprox." : ""}`;
}

// Acepta {precio} y también [precio], con o sin espacios y mayúsculas:
// "{ Precio }" funciona igual. Un marcador desconocido queda como está.
const PATRON_MARCADOR = /[{[]\s*(precio|expensas|direcci[oó]n)\s*[}\]]/gi;

export function completarDescripcion(texto: string, d: DatosParaDescripcion): string {
  return texto.replace(PATRON_MARCADOR, (_todo, nombre: string) => {
    const n = nombre.toLowerCase();
    if (n === "precio") return precioEnTexto(d);
    if (n === "expensas") return expensasEnTexto(d);
    return publicAddress(d) ?? "Consultar";
  });
}

export function tieneMarcadores(texto: string): boolean {
  PATRON_MARCADOR.lastIndex = 0;
  const hay = PATRON_MARCADOR.test(texto);
  PATRON_MARCADOR.lastIndex = 0;
  return hay;
}

// --- Precios escritos a mano --------------------------------------------

// Un monto con moneda: "$450.000", "USD 47.000", "U$S 8.000", "USD$
// 500.000", "450.000 pesos", "$ 1.250.000". Los miles con punto o coma;
// sin separador solo desde 4 cifras ("USD 8000"). "USD$" va entero: si
// no, quedaría "USD" suelto delante del marcador.
const MONEDA = String.raw`(?:(?:u\$s|u\$d|usd|us\$)(?:\s*\$)?|\$|d[oó]lares|pesos)`;
// (?!\d): "$700.0000" (un cero de más) no se toma a medias.
const MONTO = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d{4,})(?!\d|[.,]\d)`;
const PATRON_PRECIO = new RegExp(String.raw`${MONEDA}\s*(?:${MONTO})|(?:${MONTO})\s*${MONEDA}`, "gi");

// Líneas con un monto que NO es el precio de la propiedad.
const OTRO_MONTO = /m2|m²|mts?2|hect|\bha\b|permuta|anticipo|cuota|se[ñn]a|reserva|dep[oó]sito|garant|ingreso|recibo|sueldo|comisi[oó]n|honorario/i;
const LINEA_DE_PRECIO = /^\s*[-•*]?\s*(valor|precio|alquiler|canon|venta|contado)/i;
const LINEA_DE_EXPENSAS = /expensa/i;

function montoDe(fragmento: string): number | null {
  const m = /\d{1,3}(?:[.,]\d{3})+|\d{4,}/.exec(fragmento);
  return m ? Number(m[0].replace(/[.,]/g, "")) : null;
}

export interface PrecioEscrito {
  texto: string; // como está escrito: "$450.000"
  monto: number | null;
  linea: string;
}

export function preciosEscritos(texto: string): PrecioEscrito[] {
  const encontrados: PrecioEscrito[] = [];
  for (const linea of texto.split("\n")) {
    for (const m of linea.matchAll(PATRON_PRECIO)) {
      encontrados.push({ texto: m[0], monto: montoDe(m[0]), linea: linea.trim() });
    }
  }
  return encontrados;
}

export interface Propuesta {
  texto: string;
  // Montos reemplazados por un marcador.
  cambios: { antes: string; marcador: string; linea: string; coincide: boolean }[];
  // Montos que quedaron escritos porque no está claro que sean el precio
  // (una seña, el valor del m², una permuta, o una ficha con precio de
  // venta y de alquiler): para revisar a mano.
  sinTocar: PrecioEscrito[];
}

type Clase = "precio" | "expensas" | "candidato" | "dejar";

// Reemplaza por {precio} (o {expensas}) los montos escritos que son el
// precio de la ficha:
// 1. Los que coinciden exactamente con el precio de la ficha (salvo en
//    líneas de m², permuta, seña, cuotas...).
// 2. Si ninguno coincide: el de la línea "Valor…", "Precio…",
//    "Alquiler…", pero solo si hay UNA sola. Es la que quedó con el
//    precio viejo; `coincide: false` lo marca. Con dos o más (venta y
//    alquiler, contado y financiado) no se sabe cuál es: no se toca.
// Expensas: se reemplazan solo si coinciden con las de la ficha.
// Lo demás queda como estaba, en `sinTocar`.
//
// Con `soloCoincidentes` no se aplica el punto 2: un precio escrito que
// no coincide puede ser viejo, pero también el de contado contra el
// financiado, o "con cochera". El script de las descripciones existentes
// lo usa así y deja esos casos para que los decida una persona.
export function proponerMarcadores(
  texto: string,
  d: DatosParaDescripcion,
  opciones: { soloCoincidentes?: boolean } = {}
): Propuesta {
  const precio = numero(d.priceAmount);
  const expensas = numero(d.expenses);

  const lineas = texto.split("\n");
  const montos: { linea: number; desde: number; texto: string; monto: number | null; clase: Clase }[] = [];
  lineas.forEach((linea, i) => {
    for (const m of linea.matchAll(PATRON_PRECIO)) {
      const monto = montoDe(m[0]);
      const otro = OTRO_MONTO.test(linea);
      let clase: Clase = "dejar";
      if (precio !== null && monto === precio && !otro) clase = "precio";
      else if (LINEA_DE_EXPENSAS.test(linea) && !LINEA_DE_PRECIO.test(linea)) clase = expensas !== null && monto === expensas ? "expensas" : "dejar";
      else if (precio !== null && LINEA_DE_PRECIO.test(linea) && !otro) clase = "candidato";
      montos.push({ linea: i, desde: m.index!, texto: m[0], monto, clase });
    }
  });

  const hayExacto = montos.some((m) => m.clase === "precio");
  const candidatos = montos.filter((m) => m.clase === "candidato");
  const usarCandidato = !opciones.soloCoincidentes && !hayExacto && candidatos.length === 1;
  for (const m of candidatos) m.clase = usarCandidato ? "precio" : "dejar";

  const cambios: Propuesta["cambios"] = [];
  const sinTocar: PrecioEscrito[] = [];
  // Se reemplaza de atrás para adelante para no correr las posiciones.
  for (const m of [...montos].reverse()) {
    const lineaLimpia = lineas[m.linea].trim();
    if (m.clase === "dejar") {
      sinTocar.unshift({ texto: m.texto, monto: m.monto, linea: lineaLimpia });
      continue;
    }
    const marcador = m.clase === "precio" ? "{precio}" : "{expensas}";
    const l = lineas[m.linea];
    lineas[m.linea] = l.slice(0, m.desde) + marcador + l.slice(m.desde + m.texto.length);
    cambios.unshift({ antes: m.texto, marcador, linea: lineaLimpia, coincide: m.clase === "expensas" || m.monto === precio });
  }

  return { texto: lineas.join("\n"), cambios, sinTocar };
}
