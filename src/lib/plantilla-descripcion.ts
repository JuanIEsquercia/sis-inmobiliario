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
// Dos reglas:
// - Solo se afirma lo que está cargado. Un dato vacío no se convierte en
//   "no tiene" (sin ascensor cargado no se escribe "Acceso por escalera";
//   sin mascotas marcado no se escribe "No se aceptan mascotas").
// - Un concepto, una línea. La ficha guarda algunas cosas en dos lugares
//   (el desplegable de calefacción y la instalación "Radiadores"; el
//   número de ascensores y el amenity "Ascensor"): se juntan en una.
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
  buildingCategory?: string | null;
  // null: no se cargó. 0 es un dato: el edificio no tiene ascensor.
  buildingMainElevators?: number | null;
  installations?: string[];
  services?: string[];
  buildingAmenities?: string[];
  aptoCredito?: boolean | null;
  aptoProfesional?: boolean;
  // true / false si se sabe; null o ausente si no se cargó.
  aceptaMascotas?: boolean | null;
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

  const amenities = d.buildingAmenities ?? [];
  const instalaciones = d.installations ?? [];
  const enEdificio = d.propertyType === "Departamento" || d.propertyType === "Oficina";
  // Ascensor: el número de ascensores o el amenity, en una sola línea.
  // "Acceso por escalera" solo si se cargó 0 ascensores, nunca por falta
  // del dato.
  const conAscensor = positivo(d.buildingMainElevators) || amenities.some((a) => clave(a) === "ascensor");
  const enAltura = !!d.addressFloor && !/^(pb|planta baja)$/i.test(d.addressFloor);
  if (!conAscensor && d.buildingMainElevators === 0 && enAltura) lista.push("Acceso por escalera");

  if (d.disposition) lista.push(`Disposición: ${d.disposition.toLowerCase()}`);
  if (d.orientation) lista.push(`Orientación ${d.orientation.toLowerCase()}`);

  const clima = climatizacion(d.heating, instalaciones);
  const agua = aguaCaliente(d.hotWater, instalaciones);
  lista.push(...clima.lineas, ...agua.lineas);
  const usadas = new Set([...clima.usadas, ...agua.usadas]);
  for (const i of instalaciones) if (!usadas.has(clave(i))) lista.push(i);

  if (positivo(d.backyardArea)) lista.push(`Fondo libre de ${m2(d.backyardArea)}`);
  if (d.gatedCommunity) lista.push("Barrio cerrado");

  // En un departamento son del edificio; en una casa, de la propiedad.
  // "Lavadero" puede estar en las dos listas: queda una vez.
  const resto = amenities.filter((a) => clave(a) !== "ascensor" && !instalaciones.some((i) => clave(i) === clave(a)));
  if (enEdificio) {
    const delEdificio = [...(conAscensor ? ["ascensor"] : []), ...resto.map((a) => a.toLowerCase())];
    if (delEdificio.length === 1) lista.push(`Edificio con ${delEdificio[0]}`);
    else if (delEdificio.length > 1) lista.push(`Edificio con: ${delEdificio.join(", ")}`);
  } else {
    if (conAscensor) lista.push("Ascensor");
    lista.push(...resto);
  }
  // Terrenos y campos: los servicios de la zona son lo que se describe.
  if (!conAmbientes && (d.services ?? []).length > 0) lista.push(`Servicios: ${d.services!.join(", ").toLowerCase()}`);

  // Último resguardo: nada repetido aunque llegue escrito distinto.
  const vistas = new Set<string>();
  const unicas = lista.filter((l) => !vistas.has(clave(l)) && !!vistas.add(clave(l)));
  unicas.push(`${COMPLETAR}: otros destacados (ambientes, terminaciones, mejoras)]`);
  return unicas.map((l) => `- ${l}`);
}

// Sin tildes ni mayúsculas, para comparar.
function clave(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

// Calefacción y aire: el desplegable y las instalaciones nombran lo mismo
// de distinta manera ("Tiro balanceado" / "Calefacción tiro balanceado").
// Cada nombre va a uno solo; "" es la instalación genérica "Calefacción".
const CLIMA: Record<string, string> = {
  "acondicionador de aire": "aire",
  "aire acondicionado": "aire",
  "tiro balanceado": "tiro balanceado",
  "calefaccion tiro balanceado": "tiro balanceado",
  "losa radiante": "losa radiante",
  "piso radiante": "losa radiante",
  "radiadores": "radiadores",
  "hogar a lena": "hogar a leña",
  "estufa": "estufa",
  "central": "central",
  "calefaccion": "",
};

function climatizacion(heating: string | null | undefined, instalaciones: string[]) {
  const usadas = instalaciones.map(clave).filter((k) => k in CLIMA);
  const fuentes = [...(heating && clave(heating) in CLIMA ? [CLIMA[clave(heating)]] : []), ...usadas.map((k) => CLIMA[k])];
  const lineas: string[] = [];
  if (fuentes.includes("aire")) lineas.push("Aire acondicionado");
  const calefaccion = [...new Set(fuentes.filter((f) => f !== "aire" && f !== ""))];
  if (calefaccion.length > 0) lineas.push(`Calefacción: ${calefaccion.join(", ")}`);
  else if (fuentes.includes("")) lineas.push("Calefacción");
  return { lineas, usadas };
}

// Agua caliente: el desplegable y las instalaciones Termotanque / Calefón.
const AGUA: Record<string, string> = { termotanque: "termotanque", calefon: "calefón" };

function aguaCaliente(hotWater: string | null | undefined, instalaciones: string[]) {
  const usadas = instalaciones.map(clave).filter((k) => k in AGUA);
  const tipos = [...new Set([...(hotWater ? [hotWater.toLowerCase()] : []), ...usadas.map((k) => AGUA[k])])];
  return { lineas: tipos.length > 0 ? [`Agua caliente: ${tipos.join(", ")}`] : [], usadas };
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
  if (d.isNew || d.buildingCategory === "A estrenar") return "A estrenar";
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
      // Expensas vacías puede ser "no tiene" o "no lo cargué".
      positivo(d.expenses) ? "Expensas: {expensas}" : `Expensas: ${COMPLETAR}: monto, o "No tiene expensas"]`,
      d.taxesPaidBy === "PROPIETARIO" ? "Impuestos a cargo del propietario" : null,
    ].filter((x): x is string => !!x),
    [
      d.aceptaMascotas === true
        ? "Se aceptan mascotas"
        : d.aceptaMascotas === false
          ? "No se aceptan mascotas"
          : `Mascotas: ${COMPLETAR}: se aceptan / no se aceptan]`,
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
