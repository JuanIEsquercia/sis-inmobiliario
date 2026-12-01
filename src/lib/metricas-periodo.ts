// Período del tablero de métricas, en hora argentina. Sin base de datos
// (lo usan el tablero y las pruebas).

export const ZONA = "America/Argentina/Buenos_Aires";
// Argentina no tiene horario de verano: medianoche local = 03:00 UTC.
const DESFASE_HORAS = 3;

export interface Periodo {
  desde: Date; // inclusive
  hasta: Date; // exclusive
  dias: string[]; // YYYY-MM-DD (hora argentina), uno por día del período
  etiqueta: string;
  clave: string; // "7" | "30" | "90" | "YYYY-MM"
}

function diaArgentina(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

function inicioDeDia(dia: string): Date {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, DESFASE_HORAS));
}

function sumarDias(dia: string, n: number): string {
  const f = inicioDeDia(dia);
  f.setUTCDate(f.getUTCDate() + n);
  return diaArgentina(f);
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// "7", "30", "90" (últimos N días, hoy incluido) o "YYYY-MM" (un mes).
export function resolverPeriodo(parametro: string | undefined, ahora = new Date()): Periodo {
  const hoy = diaArgentina(ahora);
  const mes = parametro?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (mes) {
    const y = Number(mes[1]);
    const m = Number(mes[2]);
    const primero = `${mes[1]}-${mes[2]}-01`;
    const siguiente = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const dias: string[] = [];
    for (let d = primero; d < siguiente && d <= hoy; d = sumarDias(d, 1)) dias.push(d);
    return {
      desde: inicioDeDia(primero),
      hasta: inicioDeDia(siguiente),
      dias,
      etiqueta: `${MESES[m - 1]} de ${y}`,
      clave: parametro!,
    };
  }

  const n = parametro === "7" ? 7 : parametro === "90" ? 90 : 30;
  const primero = sumarDias(hoy, -(n - 1));
  const dias: string[] = [];
  for (let d = primero; d <= hoy; d = sumarDias(d, 1)) dias.push(d);
  return {
    desde: inicioDeDia(primero),
    hasta: inicioDeDia(sumarDias(hoy, 1)),
    dias,
    etiqueta: `últimos ${n} días`,
    clave: String(n),
  };
}
