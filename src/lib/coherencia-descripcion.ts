// Control de coherencia entre la descripción (texto libre) y los datos
// de la ficha. Avisa dos cosas, sin bloquear el guardado:
//
// - "contradice": el texto dice algo que la ficha desmiente ("ascensor"
//   con 0 ascensores cargados, "no se aceptan mascotas" con la casilla
//   marcada, "VENDE" en una ficha de alquiler).
// - "falta": el texto menciona algo que la ficha no tiene cargado
//   ("pileta" sin el amenity). No es un error del texto, pero sin el dato
//   la propiedad no aparece en los filtros del sitio ni en los portales.
//
// Es a propósito conservador: solo mira frases claras y, para contar
// dormitorios y baños, el título o renglones que son solo el número
// ("- 2 baños"). Un "1 dormitorio con vestidor" en una lista no cuenta,
// porque describe uno de varios.
//
// Módulo puro: lo usa el editor de la descripción y las pruebas de
// scripts/tests/reglas.test.ts.

import type { DatosPlantilla } from "./plantilla-descripcion";

export interface AvisoCoherencia {
  tipo: "contradice" | "falta";
  mensaje: string;
}

function clave(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const NUMEROS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};
const NUMERO = "(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)";
const aNumero = (s: string) => NUMEROS[s] ?? Number(s);

const positivo = (n: number | null | undefined): n is number => typeof n === "number" && n > 0;

// Saca del texto las frases que niegan algo, para que la búsqueda de la
// afirmación no las cuente ("sin ascensor" no es "ascensor").
function sin(texto: string, negaciones: RegExp): string {
  return texto.replace(new RegExp(negaciones.source, "g"), " ");
}

export function revisarCoherencia(descripcion: string, d: DatosPlantilla): AvisoCoherencia[] {
  const avisos: AvisoCoherencia[] = [];
  const contradice = (mensaje: string) => avisos.push({ tipo: "contradice", mensaje });
  const falta = (mensaje: string) => avisos.push({ tipo: "falta", mensaje });

  const texto = clave(descripcion);
  const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  const titulo = lineas[0] ?? "";

  // Operación: lo dice el título. "VENDE / ALQUILA" vale para las dos.
  const tituloVende = /\b(vende|venta)\b/.test(titulo);
  const tituloAlquila = /\b(alquila|alquiler)\b/.test(titulo);
  if (d.operationType === "For Sale" && tituloAlquila && !tituloVende) contradice("El título dice ALQUILA y la ficha es de venta.");
  if (d.operationType === "For Rent" && tituloVende && !tituloAlquila) contradice("El título dice VENDE y la ficha es de alquiler.");

  // Dormitorios y baños: el número del título o, si un solo renglón del
  // cuerpo habla de eso, el número con que empieza. Con varios renglones
  // ("Un dormitorio en planta baja", "3 dormitorios arriba") no se suma:
  // se deja pasar.
  const conteo = (palabra: string) => {
    const enTitulo = titulo.match(new RegExp(`\\b${NUMERO}\\s+${palabra}\\b`));
    if (enTitulo) return aNumero(enTitulo[1]);
    const menciones = lineas.slice(1).filter((l) => new RegExp(`\\b${palabra}\\b`).test(l));
    // "Un baño completo y uno social" son dos: un renglón que suma se deja.
    if (menciones.length !== 1 || /\b(y|mas)\s+(uno|una|otro|otra|dos|tres|\d)\b|\+/.test(menciones[0])) return null;
    const m = menciones[0].match(new RegExp(`^[-•*]?\\s*${NUMERO}\\s+${palabra}\\b`));
    return m ? aNumero(m[1]) : null;
  };
  const dormitorios = conteo("(?:dormitorios?|habitaciones?)");
  if (dormitorios !== null && d.rooms != null && dormitorios !== d.rooms) {
    contradice(`La descripción dice ${dormitorios} dormitorio(s) y la ficha tiene ${d.rooms}.`);
  } else if (dormitorios !== null && d.rooms == null) {
    falta(`La descripción dice ${dormitorios} dormitorio(s): cargalos en la ficha.`);
  }
  const banos = conteo("banos?");
  if (banos !== null && d.bathrooms != null && banos !== d.bathrooms) {
    contradice(`La descripción dice ${banos} baño(s) y la ficha tiene ${d.bathrooms}.`);
  } else if (banos !== null && d.bathrooms == null) {
    falta(`La descripción dice ${banos} baño(s): cargalos en la ficha.`);
  }

  // Ascensor.
  // "Acceso independiente por escalera" no dice que no haya ascensor.
  const sinAscensorTxt = /\b(sin ascensor|no tiene ascensor|acceso por escalera|piso \d{1,2} por escalera)\b/;
  const fichaConAscensor = positivo(d.buildingMainElevators) || (d.buildingAmenities ?? []).some((a) => clave(a) === "ascensor");
  const dicesSinAscensor = sinAscensorTxt.test(texto);
  const diceAscensor = /\bascensor(es)?\b/.test(sin(texto, sinAscensorTxt));
  if (dicesSinAscensor && fichaConAscensor) contradice("La descripción dice que no hay ascensor (o que el acceso es por escalera) y la ficha tiene ascensor.");
  if (diceAscensor && d.buildingMainElevators === 0 && !fichaConAscensor) contradice("La descripción menciona ascensor y la ficha tiene 0 ascensores.");
  else if (diceAscensor && !fichaConAscensor) falta("La descripción menciona ascensor: marcá «Ascensor» en amenities o cargá los ascensores.");
  else if (dicesSinAscensor && d.buildingMainElevators == null && d.addressFloor && !/^(pb|planta baja)$/i.test(d.addressFloor)) {
    falta("La descripción dice que el acceso es por escalera: cargá 0 en ascensores.");
  }

  // Mascotas. En el formulario, la casilla marcada llega como true.
  const noMascotas = /\b(no se aceptan (\w+ ni )?mascotas|no acepta mascotas|no se permiten mascotas|sin mascotas)\b/;
  const siMascotas = /\b(se aceptan mascotas|acepta mascotas|apto mascotas|pet friendly)\b/;
  if (noMascotas.test(texto) && d.aceptaMascotas === true) contradice("La descripción dice que no se aceptan mascotas y la ficha tiene marcado «Acepta mascotas».");
  if (siMascotas.test(sin(texto, noMascotas)) && d.aceptaMascotas === false) contradice("La descripción dice que se aceptan mascotas y la ficha dice que no.");
  else if (siMascotas.test(sin(texto, noMascotas)) && d.aceptaMascotas == null) falta("La descripción dice que se aceptan mascotas: marcá «Acepta mascotas».");

  // Expensas.
  if (/\b(no tiene expensas|sin expensas|no paga expensas)\b/.test(texto) && positivo(d.expenses)) {
    contradice("La descripción dice que no tiene expensas y la ficha tiene un monto de expensas.");
  }

  // Apto crédito.
  const noCredito = /\bno (es )?apto (a )?credito\b/;
  if (noCredito.test(texto) && d.aptoCredito === true) contradice("La descripción dice que no es apto crédito y la ficha dice que sí.");
  const diceCredito = /\bapto (a )?credito\b/.test(sin(texto, noCredito));
  if (diceCredito && d.aptoCredito === false) contradice("La descripción dice apto crédito y la ficha dice que no.");
  else if (diceCredito && d.aptoCredito == null) falta("La descripción dice apto crédito: elegí «Sí» en «Apto crédito».");

  // Apto profesional.
  if (/\bapto (uso )?profesional\b/.test(sin(texto, /\bno (es )?apto (uso )?profesional\b/)) && !d.aptoProfesional) {
    falta("La descripción dice apto profesional: marcá «Apto profesional».");
  }

  // Cocheras.
  const cocheras = (d.coveredGarages ?? 0) + (d.semiCoveredGarages ?? 0) + (d.openGarages ?? 0);
  const sinCochera = /\b(sin cochera|no tiene cochera|sin garage|sin garaje)\b/;
  if (sinCochera.test(texto) && cocheras > 0) contradice("La descripción dice que no tiene cochera y la ficha tiene cocheras cargadas.");
  // "Cochera opcional" (aparte, con costo) no es de la propiedad.
  const opcional = /\bcocheras? opcional(es)?\b/;
  if (/\b(cocheras?|garages?|garajes?)\b/.test(sin(sin(texto, sinCochera), opcional)) && cocheras === 0) {
    falta("La descripción menciona cochera y la ficha no tiene cocheras cargadas.");
  }

  // Aire acondicionado.
  const fichaConAire = [d.heating ?? "", ...(d.installations ?? [])].some((v) => /aire/.test(clave(v)));
  if (/\b(aires? acondicionados?|split)\b/.test(texto) && !fichaConAire) falta("La descripción menciona aire acondicionado: marcalo en instalaciones.");

  // Pileta.
  const fichaConPileta = (d.buildingAmenities ?? []).some((a) => /pileta|piscina|pool/.test(clave(a)));
  if (/\b(pileta|piscina)\b/.test(texto) && !fichaConPileta) falta("La descripción menciona pileta: marcala en amenities.");

  // Piso del departamento.
  const piso = texto.match(/\bpiso (\d{1,2})\b/);
  if (piso) {
    const fichaPiso = d.addressFloor?.trim() ?? "";
    if (fichaPiso === "") falta(`La descripción dice piso ${piso[1]}: cargá el piso en la ficha.`);
    else if (/^\d+$/.test(fichaPiso) && Number(fichaPiso) !== Number(piso[1])) {
      contradice(`La descripción dice piso ${piso[1]} y la ficha dice piso ${fichaPiso}.`);
    }
  }

  return avisos;
}
