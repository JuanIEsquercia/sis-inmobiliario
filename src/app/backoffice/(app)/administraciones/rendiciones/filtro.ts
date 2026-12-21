// Lee los filtros de la rendición de la URL
// (?mes=2026-12&grupo=3&titular=5&titular=8&nombre=Familia+Sottile).
// Varios titulares van en una sola rendición; `nombre` es cómo se titula
// (si no, los nombres de los titulares o el del grupo).
// Sin mes: el mes anterior al actual, que es el que se rinde a principio
// de mes.
import { mesActualArgentina } from "@/lib/alquileres";
import type { FiltroRendicion } from "@/lib/rendicion-datos";

export interface ParamsRendicion {
  mes?: string;
  grupo?: string;
  titular?: string | string[];
  nombre?: string;
}

export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function leerFiltro(p: ParamsRendicion): FiltroRendicion & { mesValue: string; nombre: string } {
  const actual = mesActualArgentina();
  const anterior = new Date(Date.UTC(actual.year, actual.month - 2, 1));
  let year = anterior.getUTCFullYear();
  let month = anterior.getUTCMonth() + 1;
  const m = p.mes?.match(/^(\d{4})-(\d{2})$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    year = Number(m[1]);
    month = Number(m[2]);
  }
  const entero = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : null);
  return {
    year,
    month,
    groupId: entero(p.grupo),
    ownerIds: [...new Set((Array.isArray(p.titular) ? p.titular : p.titular ? [p.titular] : []).map(entero).filter((n): n is number => n !== null))],
    mesValue: `${year}-${String(month).padStart(2, "0")}`,
    nombre: (p.nombre ?? "").trim().slice(0, 120),
  };
}

export function queryDe(f: FiltroRendicion & { mesValue: string; nombre: string }): string {
  const q = new URLSearchParams({ mes: f.mesValue });
  if (f.groupId !== null) q.set("grupo", String(f.groupId));
  for (const id of f.ownerIds) q.append("titular", String(id));
  if (f.nombre) q.set("nombre", f.nombre);
  return q.toString();
}

export const fmtMoney = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export const ESTADOS: Record<string, string> = {
  cobrado: "Cobrado",
  parcial: "Pago parcial",
  impago: "Impago",
  "sin-liquidacion": "Sin liquidación",
  "pre-sistema": "Cobrado fuera del sistema",
};

// A quién le entró la plata, dicho sin ambigüedad (el PDF lo lee el
// propietario: "Usted" no dejaba claro quién había cobrado).
export function quienCobro(f: { recibioPropietario: number; recibioInmobiliaria: number; sinRegistrar: number }): string {
  const partes = [
    f.recibioPropietario > 0 && "Propietario (directo)",
    f.recibioInmobiliaria > 0 && "Inmobiliaria",
    f.sinRegistrar > 0 && "Sin registrar",
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" y ") : "—";
}
