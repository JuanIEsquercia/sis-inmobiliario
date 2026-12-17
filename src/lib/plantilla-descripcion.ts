// Borrador de la descripción de una ficha, armado con sus datos y con la
// plantilla que ya usa la inmobiliaria. Siempre la misma estructura según
// la operación:
//
//   ALQUILER                         VENTA
//   ALQUILA <tipo> <dormitorios>     VENDE <tipo> <dormitorios>
//   Ubicación                        Ubicación
//   Superficie                       Medidas / superficie construida
//   Características (lista)          Características (lista)
//   Valor + expensas + servicios     Estado
//   Condiciones (mascotas,           Valor + apto crédito
//     depósito, contrato)            Condiciones (permuta, financiación)
//   Requisitos inquilino y garante
//
// El precio, las expensas y la dirección van como marcadores ({precio},
// {expensas}, {direccion}; ver descripcion.ts): quedan siempre al día.
//
// Lo que la ficha no tiene como dato (destacados que solo conoce el
// agente, plazo y ajuste del contrato, permuta, requisitos) sale como
// "[completar: ...]" para que el agente lo escriba o borre la línea. Es un
// borrador: el agente lo revisa y lo retoca antes de guardar.
//
// Módulo puro: lo usa el editor de la descripción (con los datos del
// formulario) y las pruebas de scripts/tests/reglas.test.ts.

export interface DatosPlantilla {
  operationType: string; // "For Rent" | "For Sale"
  propertyType: string;
  propertySubtype?: string | null;
  rooms?: number | null;
  bathrooms?: number | null;
  floorArea?: number | null;
  plotArea?: number | null;
  uncoveredArea?: number | null;
  backyardArea?: number | null;
  coveredGarages?: number | null;
  semiCoveredGarages?: number | null;
  openGarages?: number | null;
  addressFloor?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  condition?: string | null;
  isNew?: boolean;
  ageYears?: number | null;
  heating?: string | null;
  hotWater?: string | null;
  disposition?: string | null;
  orientation?: string | null;
  buildingMainElevators?: number | null;
  installations?: string[];
  services?: string[];
  buildingAmenities?: string[];
  aptoCredito?: boolean;
  aptoProfesional?: boolean;
  aceptaMascotas?: boolean;
  gatedCommunity?: boolean;
  depositMonths?: number | null;
  taxesPaidBy?: string | null; // "INQUILINO" | "PROPIETARIO"
  waterPaidBy?: string | null; // "INQUILINO" | "PROPIETARIO" | "EXPENSAS"
  expenses?: number | null;
}

export const COMPLETAR = "[completar";

const SIN_AMBIENTES = new Set(["Terreno", "Campo", "Cochera", "Galpón", "Quinta"]);
const MILES = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const m2 = (n: number) => `${MILES.format(n)} m²`;
const positivo = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

function tipo(d: DatosPlantilla): string {
  // "Monoambiente", "Duplex", "PH"... dicen más que "Departamento".
  return d.propertySubtype && d.propertySubtype !== d.propertyType ? d.propertySubtype : d.propertyType;
}

// En los títulos la inmobiliaria escribe la cantidad en letras: "VENDE
// CASA CUATRO DORMITORIOS".
const EN_LETRAS = ["", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ"];

function titulo(d: DatosPlantilla, verbo: string): string {
  const t = tipo(d);
  const n = d.rooms ?? 0;
  const dormitorios = positivo(n) && !SIN_AMBIENTES.has(d.propertyType) && t !== "Monoambiente"
    ? ` ${EN_LETRAS[n] ?? n} ${n === 1 ? "DORMITORIO" : "DORMITORIOS"}`
    : "";
  return `${verbo} ${t.toUpperCase()}${dormitorios}`;
}

function ubicacion(d: DatosPlantilla): string {
  const partes = ["{direccion}"];
  if (d.addressFloor) partes.push(/^(pb|planta baja)$/i.test(d.addressFloor) ? "Planta baja" : `Piso ${d.addressFloor}`);
  // "Barrio / Ciudad" muchas veces tiene la ciudad ("Corrientes"): eso no
  // es un barrio y no aporta.
  if (d.neighborhood && !/^corrientes$/i.test(d.neighborhood.trim()) && d.neighborhood !== d.city) partes.push(`Barrio ${d.neighborhood}`);
  return `Ubicación: ${partes.join(" - ")}`;
}

// "Cochera cubierta", "2 cocheras cubiertas", "4 cocheras (3 cubiertas y 1
// descubierta)".
function cocheras(d: DatosPlantilla): string | null {
  const tipos = [
    [d.coveredGarages ?? 0, "cubierta", "cubiertas"],
    [d.semiCoveredGarages ?? 0, "semicubierta", "semicubiertas"],
    [d.openGarages ?? 0, "descubierta", "descubiertas"],
  ] as const;
  const usados = tipos.filter(([n]) => n > 0);
  const total = usados.reduce((s, [n]) => s + n, 0);
  if (total === 0) return null;
  if (usados.length === 1) {
    const [n, uno, varios] = usados[0];
    return n === 1 ? `Cochera ${uno}` : `${n} cocheras ${varios}`;
  }
  const detalle = usados.map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return `${total} cocheras (${detalle.slice(0, -1).join(", ")} y ${detalle.at(-1)})`;
}

function caracteristicas(d: DatosPlantilla): string[] {
  const lista: string[] = [];
  const conAmbientes = !SIN_AMBIENTES.has(d.propertyType);
  if (conAmbientes) {
    if (tipo(d) === "Monoambiente") lista.push("Monoambiente");
    else if (positivo(d.rooms)) lista.push(plural(d.rooms, "dormitorio", "dormitorios"));
    if (positivo(d.bathrooms)) lista.push(plural(d.bathrooms, "baño", "baños"));
  }
  const coch = cocheras(d);
  if (coch) lista.push(coch);
  if (d.addressFloor && !/^(pb|planta baja)$/i.test(d.addressFloor)) {
    lista.push(positivo(d.buildingMainElevators) ? "Edificio con ascensor" : "Acceso por escalera");
  }
  if (d.disposition) lista.push(`Disposición: ${d.disposition.toLowerCase()}`);
  if (d.orientation) lista.push(`Orientación ${d.orientation.toLowerCase()}`);
  for (const i of d.installations ?? []) lista.push(i);
  if (d.heating && d.heating !== "Sin calefacción" && !(d.installations ?? []).some((i) => i.toLowerCase().includes("calefacci"))) {
    lista.push(`Calefacción: ${d.heating.toLowerCase()}`);
  }
  if (d.hotWater && !(d.installations ?? []).some((i) => i.toLowerCase() === d.hotWater!.toLowerCase())) {
    lista.push(`Agua caliente: ${d.hotWater.toLowerCase()}`);
  }
  if (positivo(d.backyardArea)) lista.push(`Fondo libre de ${m2(d.backyardArea)}`);
  if (d.gatedCommunity) lista.push("Barrio cerrado");
  // En un departamento son del edificio; en una casa, de la propiedad.
  const amenities = d.buildingAmenities ?? [];
  if (amenities.length > 0) {
    if (d.propertyType === "Departamento" || d.propertyType === "Oficina") lista.push(`Edificio con: ${amenities.join(", ").toLowerCase()}`);
    else lista.push(...amenities);
  }
  // Terrenos y campos: los servicios de la zona son lo que se describe.
  if (!conAmbientes && (d.services ?? []).length > 0) lista.push(`Servicios: ${d.services!.join(", ").toLowerCase()}`);
  lista.push(`${COMPLETAR}: otros destacados (ambientes, terminaciones, mejoras)]`);
  return lista.map((l) => `- ${l}`);
}

function medidas(d: DatosPlantilla, venta: boolean): string[] {
  const lineas: string[] = [];
  if (SIN_AMBIENTES.has(d.propertyType)) {
    if (positivo(d.plotArea)) lineas.push(`Superficie total: ${m2(d.plotArea)}`);
    lineas.push(`Medidas: ${COMPLETAR}: frente x fondo]`);
    return lineas;
  }
  if (venta && positivo(d.plotArea) && d.propertyType !== "Departamento") lineas.push(`Medidas terreno: ${m2(d.plotArea)}`);
  if (positivo(d.floorArea)) lineas.push(`${venta ? "Superficie construida" : "Superficie cubierta"}: ${m2(d.floorArea)}`);
  if (positivo(d.uncoveredArea)) lineas.push(`Superficie descubierta: ${m2(d.uncoveredArea)}`);
  return lineas;
}

function estado(d: DatosPlantilla): string | null {
  if (d.isNew) return "A estrenar";
  const partes = [d.condition ? `Estado: ${d.condition.toLowerCase()}` : null, positivo(d.ageYears) ? `antigüedad ${plural(d.ageYears, "año", "años")}` : null].filter(Boolean);
  return partes.length ? partes.join(", ") : null;
}

function bloques(...grupos: (string | null | undefined | string[])[]): string {
  // Cada grupo es un párrafo; los vacíos no dejan renglones de más.
  return grupos
    .map((g) => (Array.isArray(g) ? g.filter(Boolean).join("\n") : g ?? ""))
    .filter((g) => g.trim() !== "")
    .join("\n\n");
}

function alquiler(d: DatosPlantilla): string {
  const servicios = d.waterPaidBy === "EXPENSAS" ? "Servicios (agua incluida en expensas)" : "Servicios";
  return bloques(
    titulo(d, "ALQUILA"),
    ubicacion(d),
    medidas(d, false),
    ["Características:", ...caracteristicas(d)],
    [
      `Valor: {precio} + ${servicios}`,
      positivo(d.expenses) ? "Expensas: {expensas}" : "No tiene expensas",
      d.taxesPaidBy === "PROPIETARIO" ? "Impuestos a cargo del propietario" : null,
    ].filter((x): x is string => !!x),
    [
      d.aceptaMascotas ? "Se aceptan mascotas" : "No se aceptan mascotas",
      d.aptoProfesional ? "Apto profesional" : null,
      positivo(d.depositMonths) ? `Depósito: ${plural(d.depositMonths, "mes", "meses")}` : null,
      `Contrato de locación por ${COMPLETAR}: plazo] con ajuste cada ${COMPLETAR}: meses] según ${COMPLETAR}: índice]`,
    ].filter((x): x is string => !!x),
    [`Inquilino: ${COMPLETAR}: requisitos de ingresos]`, `Garante: ${COMPLETAR}: requisitos]`]
  );
}

function venta(d: DatosPlantilla): string {
  return bloques(
    titulo(d, "VENDE"),
    ubicacion(d),
    medidas(d, true),
    ["Características:", ...caracteristicas(d)],
    estado(d),
    ["Valor: {precio}", d.aptoCredito ? "Apto crédito" : null].filter((x): x is string => !!x),
    [`Permuta: ${COMPLETAR}: sí / no / qué acepta]`, `Financiación: ${COMPLETAR}: sí / no]`]
  );
}

export function armarDescripcion(d: DatosPlantilla): string {
  return d.operationType === "For Rent" ? alquiler(d) : venta(d);
}

// Líneas que el agente todavía tiene que completar: para avisarle antes
// de guardar.
export function lineasPorCompletar(texto: string): string[] {
  return texto.split("\n").filter((l) => l.includes(COMPLETAR)).map((l) => l.trim());
}
