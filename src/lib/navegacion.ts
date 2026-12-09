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

import { NAV_SECTIONS, type NavChild, type NavSection } from "./nav-links";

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

// Fichas (pantallas de un registro) que no están en el menú: cómo se
// llaman cuando son el origen de un "Volver".
const FICHAS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^\/backoffice\/administraciones\/\d+\/liquidaciones\/\d+$/, () => "Liquidación"],
  [/^\/backoffice\/administraciones\/(\d+)$/, (m) => `Contrato N° ${m[1]}`],
  [/^\/backoffice\/clientes\/\d+$/, () => "Ficha del cliente"],
  [/^\/backoffice\/historial\/\d+$/, () => "Historial de la propiedad"],
  [/^\/backoffice\/propiedades\/\d+$/, () => "Ficha de la propiedad"],
  [/^\/backoffice\/pedidos\/\d+$/, () => "Pedido"],
  [/^\/backoffice\/visitas\/\d+$/, () => "Visita"],
  [/^\/backoffice\/caja\/ventas\/\d+$/, () => "Venta"],
  [/^\/backoffice\/caja\/tasaciones\/\d+$/, () => "Tasación"],
  [/^\/backoffice\/caja\/comisiones\/\d+$/, () => "Comisión"],
  [/^\/backoffice\/presupuestos\/\d+$/, () => "Presupuesto"],
  [/^\/backoffice\/agentes\/\d+$/, () => "Saldo del agente"],
  [/^\/backoffice\/usuarios\/\d+$/, () => "Usuario"],
];

/** Pantalla del menú (sección o subsección) con ese path exacto, si la hay. */
function pantallaDelMenu(path: string): NavSection | NavChild | null {
  for (const s of NAV_SECTIONS) {
    const hijo = s.children?.find((c) => c.href === path);
    if (hijo) return hijo;
    if (s.href === path) return s;
  }
  return null;
}

/** Cómo se llama la pantalla de una ruta, para el texto del "Volver". */
export function etiquetaDeRuta(ruta: string): string {
  const url = new URL(ruta, "http://x");
  const path = url.pathname.replace(/(.)\/$/, "$1");
  const p = url.searchParams;

  // Las que muestran el filtro en el nombre, así se sabe a qué mes vuelve.
  if (path === "/backoffice/administraciones" && p.get("q")) return "Contratos (búsqueda)";
  if (path === "/backoffice/administraciones/liquidaciones") {
    const mes = Number(p.get("mes"));
    const anio = Number(p.get("anio"));
    if (mes >= 1 && mes <= 12 && anio) return `Liquidaciones ${MESES_CORTOS[mes - 1]} ${anio}`;
  }

  const delMenu = pantallaDelMenu(path);
  if (delMenu) return delMenu.label;
  for (const [re, nombre] of FICHAS) {
    const m = path.match(re);
    if (m) return nombre(m);
  }
  return "Pantalla anterior";
}

/** Sección del menú a la que pertenece una ruta (el Panel solo en /backoffice). */
export function seccionDeRuta(path: string): NavSection | null {
  let mejor: NavSection | null = null;
  for (const s of NAV_SECTIONS) {
    const coincide = s.href === "/backoffice" ? path === s.href : path === s.href || path.startsWith(`${s.href}/`);
    if (coincide && (!mejor || s.href.length > mejor.href.length)) mejor = s;
  }
  return mejor;
}

/**
 * Subsección activa: la de prefijo más largo, porque el href de la
 * sección (/backoffice/administraciones) también es prefijo de sus
 * hermanas (/backoffice/administraciones/liquidaciones).
 */
export function hijoActivo(path: string, hijos: NavChild[]): string | null {
  const matches = hijos.filter((c) => path === c.href || path.startsWith(`${c.href}/`));
  if (matches.length === 0) return null;
  return matches.reduce((largo, c) => (c.href.length > largo.href.length ? c : largo)).href;
}

/**
 * Qué ruta usar para marcar sección y pestaña. En una ficha a la que se
 * llegó desde una pantalla de la misma sección, se marca esa pantalla:
 * una liquidación abierta desde Liquidaciones marca "Liquidaciones", no
 * "Contratos". Se sigue la cadena de `desde` (liquidación ← contrato ←
 * Morosidad). Si el origen es de otra sección, o no hay, se marca según
 * la ruta propia.
 */
export function rutaParaResaltar(path: string, desde: string | string[] | null | undefined): string {
  let actual = desdeSeguro(desde);
  for (let i = 0; i < 6 && actual; i++) {
    const origen = soloPath(actual);
    if (pantallaDelMenu(origen)) {
      return seccionDeRuta(origen)?.href === seccionDeRuta(path)?.href ? origen : path;
    }
    actual = desdeSeguro(new URL(actual, "http://x").searchParams.get(PARAM_DESDE));
  }
  return path;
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
