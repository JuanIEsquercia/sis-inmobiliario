// Códigos de propiedad: la numeración correlativa de la inmobiliaria
// (la misma que asigna Adinco), compartida entre las fichas (Listing.code)
// y las propiedades del Historial (Unit.propertyCode).
//
// Funciones puras: no tocan la base, así se pueden probar solas.

// Forma canónica de un código: solo el número final, sin ceros a la
// izquierda. El panel de Adinco muestra el código como "GARC1-359" y así
// quedó cargado en algunas propiedades del Historial; el feed lo manda
// como "359". Las dos formas son la misma propiedad.
//
//   "359"        -> "359"
//   "GARC1-359"  -> "359"
//   "garc1-0359" -> "359"
//   " 42 "       -> "42"
//   "sin código" -> null
//   "4/Lote 2 Mz 3" -> "4"   (unidad de la ficha 4: ver codigoDeUnidad)
export function normalizarCodigo(codigo: string | null | undefined): string | null {
  if (!codigo) return null;
  const [base] = codigo.split(SEPARADOR_UNIDAD);
  const m = base.trim().match(/(\d+)\s*$/);
  if (!m) return null;
  return String(Number.parseInt(m[1], 10));
}

// Loteos y desarrollos: una ficha (el loteo, el edificio) tiene varias
// unidades del Historial, una por cada lote o departamento que se vende o
// alquila. El código de esas unidades es el de la ficha más la unidad,
// separados por "/": "4/Lote 2 Mz 3", "120/9° B". Así el código sigue
// siendo único y normalizarCodigo lo lleva a la ficha ("4").
export const SEPARADOR_UNIDAD = "/";

export function codigoDeUnidad(codigoFicha: string, unidad: string): string {
  const base = normalizarCodigo(codigoFicha) ?? codigoFicha.trim();
  const detalle = unidad.replaceAll(SEPARADOR_UNIDAD, "-").replace(/\s+/g, " ").trim();
  return `${base}${SEPARADOR_UNIDAD}${detalle}`;
}

// Qué códigos guardados corresponden a un número buscado ("4"), para los
// buscadores del backoffice. Además del código exacto entran:
//   - las unidades de esa ficha: "4/Lote 2 Mz 3" (loteos y desarrollos).
//     Sin esto, buscar "4" no traía ningún contrato del loteo, porque
//     todos están sobre una unidad y ninguno tiene el código "4" a secas;
//   - la forma del panel de Adinco: "GARC1-4" (ver normalizarCodigo).
// No entra "14" ni "40": un número corto no se busca "adentro" del código.
// Cada condición va como objeto de filtro de Prisma sobre el texto del
// código (sin depender de Prisma acá, para poder probarlo sin base).
export type CondicionCodigo = { equals: string } | { startsWith: string } | { endsWith: string };

export function condicionesDeCodigo(buscado: string): CondicionCodigo[] {
  const codigo = normalizarCodigo(buscado);
  if (!codigo) return [];
  return [
    { equals: codigo },
    { startsWith: `${codigo}${SEPARADOR_UNIDAD}` },
    { endsWith: `-${codigo}` },
  ];
}

// La unidad dentro de la ficha ("Lote 2 Mz 3"), o null si el código es de
// una propiedad entera.
export function unidadDelCodigo(codigo: string | null | undefined): string | null {
  if (!codigo) return null;
  const i = codigo.indexOf(SEPARADOR_UNIDAD);
  if (i < 0) return null;
  return codigo.slice(i + 1).trim() || null;
}

// Códigos de relleno que no cuentan para la numeración: hubo cargas con
// "0" o "1" cuando no se sabía el código real.
const CODIGOS_DE_RELLENO = new Set(["0", "1"]);

// Número más alto entre todos los códigos dados (de fichas y de unidades),
// ignorando los de relleno y los que no tienen número.
export function codigoMaximo(codigos: (string | null | undefined)[]): number {
  let max = 0;
  for (const c of codigos) {
    const n = normalizarCodigo(c);
    if (n === null || CODIGOS_DE_RELLENO.has(n)) continue;
    max = Math.max(max, Number(n));
  }
  return max;
}
