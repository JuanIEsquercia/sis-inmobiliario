// "Volver" que respeta el recorrido.
//
// Una misma ficha (un contrato, una liquidación) se abre desde varias
// pantallas: el listado, Liquidaciones de un mes, Morosidad, el panel,
// la ficha de un cliente... Antes el "Volver" de cada ficha apuntaba fijo
// al nivel de arriba (la liquidación siempre volvía al contrato), así que
// si entrabas desde Liquidaciones de noviembre terminabas en otro lado.
//
// Ahora cada enlace que abre una ficha le pasa en `?desde=` la pantalla
// de origen, con sus filtros (mes, búsqueda). La ficha arma su "Volver"
// con eso. Si no viene (pestaña nueva, enlace compartido, buscador), se
// vuelve al nivel de arriba, como antes.
//
// No se usa el "atrás" del navegador a propósito: falla justamente en
// los casos de pestaña nueva o enlace pegado, y no se puede mostrar a
// dónde va a llevar.
//
// Todo acá es puro (sin base ni React) para poder probarlo en
// scripts/tests/reglas.test.ts.

export const PARAM_DESDE = "desde";

/** Destino de un "Volver": a dónde lleva y cómo se llama. */
export interface Destino {
  href: string;
  label: string;
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * El `desde` tal como llega en searchParams, si es una ruta interna del
 * backoffice. Cualquier otra cosa se descarta: el valor termina en un
 * href, así que no puede apuntar fuera del sistema (`//otro-sitio`,
 * `https://...`, `javascript:`).
 */
export function desdeSeguro(valor: string | string[] | undefined | null): string | null {
  const v = Array.isArray(valor) ? valor[0] : valor;
  if (!v || v.length > 2000) return null;
  if (v !== "/backoffice" && !/^\/backoffice[/?#]/.test(v)) return null;
  if (v.includes("\\") || v.includes("//")) return null;
  return v;
}

/** Agrega `?desde=` (o `&desde=`) a un href, antes del #ancla si tiene. */
export function conDesde(href: string, desde: string | null | undefined): string {
  if (!desde) return href;
  const hashAt = href.indexOf("#");
  const base = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}${PARAM_DESDE}=${encodeURIComponent(desde)}${hash}`;
}

/** Arma la ruta de una pantalla con sus filtros, para usarla como `desde`. */
export function rutaConParams(pathname: string, params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${pathname}?${s}` : pathname;
}

/** Solo el path, sin query ni ancla (para comparar destinos). */
export function soloPath(href: string): string {
  return href.split(/[?#]/)[0];
}

/** Cómo se llama la pantalla de una ruta, para el texto del "Volver". */
export function etiquetaDeRuta(ruta: string): string {
  const url = new URL(ruta, "http://x");
  const path = url.pathname.replace(/\/$/, "");
  const p = url.searchParams;

  if (path === "/backoffice") return "Panel";
  if (path === "/backoffice/administraciones") return p.get("q") ? "Contratos (búsqueda)" : "Contratos";
  if (path === "/backoffice/administraciones/liquidaciones") {
    const mes = Number(p.get("mes"));
    const anio = Number(p.get("anio"));
    return mes >= 1 && mes <= 12 && anio ? `Liquidaciones ${MESES_CORTOS[mes - 1]} ${anio}` : "Liquidaciones";
  }
  if (path === "/backoffice/administraciones/actualizaciones") return "Actualizaciones";
  if (path === "/backoffice/administraciones/morosidad") return "Morosidad";

  let m = path.match(/^\/backoffice\/administraciones\/(\d+)\/liquidaciones\/\d+$/);
  if (m) return "Liquidación";
  m = path.match(/^\/backoffice\/administraciones\/(\d+)$/);
  if (m) return `Contrato N° ${m[1]}`;
  if (/^\/backoffice\/clientes\/\d+$/.test(path)) return "Ficha del cliente";
  if (path === "/backoffice/clientes") return "Clientes";
  if (/^\/backoffice\/historial\/\d+$/.test(path)) return "Historial de la propiedad";
  if (path === "/backoffice/historial") return "Historial";

  return "Pantalla anterior";
}

/**
 * El "Volver" de una ficha: a la pantalla de origen si vino una válida
 * en `desde`, o al nivel de arriba (`porDefecto`) si no.
 */
export function destinoVolver(desde: string | string[] | undefined | null, porDefecto: Destino): Destino {
  const ruta = desdeSeguro(desde);
  if (!ruta) return porDefecto;
  return { href: ruta, label: etiquetaDeRuta(ruta) };
}
