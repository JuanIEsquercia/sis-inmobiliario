// Reglas puras de las métricas del sitio (docs/plan-metricas.md): qué
// eventos existen, cómo se valida lo que manda el navegador, de dónde
// llegó la visita, qué dispositivo usa y qué es un bot. Sin base de
// datos ni APIs del navegador: lo usan la ruta /api/eventos, el tablero
// y las pruebas (scripts/tests).

export const TIPOS_EVENTO = [
  "VISITA",
  "BUSQUEDA",
  "VISTA_FICHA",
  "CLIC_WHATSAPP",
  "COMPARTIR",
  "CONTACTO",
] as const;

export type TipoEvento = (typeof TIPOS_EVENTO)[number];

// Filtros del listado que se guardan con cada búsqueda. Son los mismos
// parámetros de /propiedades (ver PageSearchParams), con los mismos
// nombres para que el tablero los lea sin traducir.
export const CLAVES_FILTRO = [
  "operacion",
  "tipo",
  "ciudad",
  "precioMin",
  "precioMax",
  "dormitorios",
  "aptoCredito",
  "calle",
  "codigo",
] as const;

export type ClaveFiltro = (typeof CLAVES_FILTRO)[number];
export type FiltrosBusqueda = Partial<Record<ClaveFiltro, string>>;

const LARGO_MAX_FILTRO = 80;

// Se queda solo con los filtros conocidos y con valor, recortados. Lo
// que no es un filtro del listado (page, utm_*, cualquier otra cosa) no
// se guarda. Devuelve null si no queda ninguno: eso no es una búsqueda,
// es mirar el catálogo completo.
export function limpiarFiltros(entrada: unknown): FiltrosBusqueda | null {
  if (!entrada || typeof entrada !== "object") return null;
  const fuente = entrada as Record<string, unknown>;
  const salida: FiltrosBusqueda = {};
  for (const clave of CLAVES_FILTRO) {
    const valor = fuente[clave];
    if (typeof valor !== "string") continue;
    const limpio = valor.trim().slice(0, LARGO_MAX_FILTRO);
    if (!limpio) continue;
    // Apto crédito solo filtra marcado ("true"); cualquier otro valor
    // es como no haberlo tocado (ver PropiedadesPage).
    if (clave === "aptoCredito" && limpio !== "true") continue;
    salida[clave] = limpio;
  }
  return Object.keys(salida).length > 0 ? salida : null;
}

// Clave estable de una búsqueda (mismos filtros, mismo orden), para no
// contar dos veces la misma búsqueda dentro de una visita: volver atrás
// desde una ficha o pasar de página no es buscar de nuevo.
export function claveBusqueda(filtros: FiltrosBusqueda): string {
  return CLAVES_FILTRO.filter((c) => filtros[c] !== undefined)
    .map((c) => `${c}=${filtros[c]}`)
    .join("&");
}

// --- Origen del tráfico ---

export const ORIGENES = [
  "google",
  "bing",
  "chatgpt",
  "perplexity",
  "gemini",
  "copilot",
  "claude",
  "instagram",
  "facebook",
  "whatsapp",
  "otro-buscador",
  "directo",
  "otro",
] as const;

export type Origen = (typeof ORIGENES)[number];

export const ETIQUETA_ORIGEN: Record<Origen, string> = {
  google: "Google",
  bing: "Bing",
  chatgpt: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  copilot: "Copilot",
  claude: "Claude",
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  "otro-buscador": "Otro buscador",
  directo: "Directo",
  otro: "Otro sitio",
};

export const ORIGENES_IA: Origen[] = ["chatgpt", "perplexity", "gemini", "copilot", "claude"];

// El orden importa: los asistentes de IA van antes que los buscadores,
// porque Gemini vive en gemini.google.com y Copilot en copilot.microsoft.com
// (dominios de Google y Microsoft) y no son "Google" ni "Bing".
const REGLAS_HOST: [RegExp, Origen][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/(^|\.)(gemini\.google\.com|bard\.google\.com)$/, "gemini"],
  [/(^|\.)(copilot\.microsoft\.com|copilot\.cloud\.microsoft)$/, "copilot"],
  [/(^|\.)claude\.ai$/, "claude"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)(instagram\.com|l\.instagram\.com)$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(duckduckgo\.com|search\.yahoo\.com|yahoo\.com|ecosia\.org|yandex\.[a-z]+|search\.brave\.com)$/, "otro-buscador"],
];

// Los utm_source que se ven en la práctica: ChatGPT agrega
// utm_source=chatgpt.com a los links que cita, y las campañas propias
// pueden usar el nombre de la red.
const REGLAS_UTM: [RegExp, Origen][] = [
  [/chatgpt|openai/, "chatgpt"],
  [/perplexity/, "perplexity"],
  [/gemini|bard/, "gemini"],
  [/copilot/, "copilot"],
  [/claude|anthropic/, "claude"],
  [/^(ig|instagram)/, "instagram"],
  [/^(fb|facebook|meta)/, "facebook"],
  [/whatsapp|^wa$/, "whatsapp"],
  [/google/, "google"],
  [/bing/, "bing"],
];

// Host de una URL de procedencia, en minúscula y sin "www.". null si no
// hay o no es una URL http(s).
export function hostDeReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

// De dónde llegó la visita. El utm_source manda sobre el sitio de
// procedencia (es una marca explícita y muchas apps no mandan
// procedencia). Si viene de nuestro propio sitio o no viene de ningún
// lado, es "directo".
export function clasificarOrigen(params: {
  referrerHost: string | null;
  utmSource?: string | null;
  hostPropio?: string | null;
}): Origen {
  const utm = params.utmSource?.trim().toLowerCase();
  if (utm) {
    for (const [regla, origen] of REGLAS_UTM) if (regla.test(utm)) return origen;
  }

  const host = params.referrerHost?.toLowerCase().replace(/^www\./, "") ?? null;
  const propio = params.hostPropio?.toLowerCase().replace(/^www\./, "") ?? null;
  if (!host || (propio && host === propio)) return utm ? "otro" : "directo";

  for (const [regla, origen] of REGLAS_HOST) if (regla.test(host)) return origen;
  return "otro";
}

// --- Dispositivo y bots ---

export const DISPOSITIVOS = ["mobile", "tablet", "desktop"] as const;
export type Dispositivo = (typeof DISPOSITIVOS)[number];

export const ETIQUETA_DISPOSITIVO: Record<Dispositivo, string> = {
  mobile: "Celular",
  tablet: "Tablet",
  desktop: "Computadora",
};

// Por el user-agent. Las tablets Android no dicen "Mobile" (los
// celulares sí). OJO: el iPad con iPadOS 13+ se presenta como una Mac
// en Safari y no se puede distinguir desde acá: cuenta como computadora.
export function detectarDispositivo(userAgent: string | null | undefined): Dispositivo {
  if (!userAgent) return "desktop";
  if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(userAgent)) return "tablet";
  if (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) return "tablet";
  if (/Mobi|Android|iPhone|iPod|Windows Phone|Opera Mini|IEMobile/i.test(userAgent)) return "mobile";
  return "desktop";
}

export const SISTEMAS = ["android", "ios", "windows", "macos", "linux", "otro"] as const;
export type Sistema = (typeof SISTEMAS)[number];

export const ETIQUETA_SISTEMA: Record<Sistema, string> = {
  android: "Android",
  ios: "iPhone / iPad",
  windows: "Windows",
  macos: "Mac",
  linux: "Linux",
  otro: "Otro",
};

// El orden importa: Android declara "Linux" e iOS declara "like Mac OS X".
export function detectarSistema(userAgent: string | null | undefined): Sistema {
  if (!userAgent) return "otro";
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  if (/Linux|X11|CrOS/i.test(userAgent)) return "linux";
  return "otro";
}

// Rastreadores, previsualizadores de links y navegadores automatizados.
// No ejecutan nuestro JavaScript casi nunca, pero los que sí (Googlebot
// renderiza la página) no son visitas de personas.
const PATRON_BOT =
  /bot|crawl|spider|slurp|mediapartners|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|whatsapp|telegram|discord|embedly|curl|wget|python|axios|node-fetch|go-http|java\/|okhttp|scrapy|phantomjs|selenium|playwright|puppeteer/i;

export function esBot(userAgent: string | null | undefined): boolean {
  if (!userAgent || userAgent.length < 20) return true;
  return PATRON_BOT.test(userAgent);
}

// --- Validación del cuerpo que manda el navegador ---

export interface EventoEntrante {
  tipo: TipoEvento;
  visitId: string;
  path: string;
  listingId: number | null;
  filtros: FiltrosBusqueda | null;
  resultados: number | null;
  referrerHost: string | null;
  utmSource: string | null;
}

const PATRON_VISIT_ID = /^[A-Za-z0-9-]{8,40}$/;

// Devuelve el evento validado o null si algo no cierra. Todo lo que
// viene del navegador se trata como no confiable: tipos, largos y
// rangos se controlan acá antes de tocar la base.
export function validarEvento(cuerpo: unknown): EventoEntrante | null {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const c = cuerpo as Record<string, unknown>;

  const tipo = c.t;
  if (typeof tipo !== "string" || !(TIPOS_EVENTO as readonly string[]).includes(tipo)) return null;

  const visitId = c.v;
  if (typeof visitId !== "string" || !PATRON_VISIT_ID.test(visitId)) return null;

  const path = c.p;
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;

  let listingId: number | null = null;
  if (c.l !== undefined && c.l !== null) {
    if (typeof c.l !== "number" || !Number.isInteger(c.l) || c.l <= 0 || c.l > 2_147_483_647) return null;
    listingId = c.l;
  }

  let resultados: number | null = null;
  if (c.n !== undefined && c.n !== null) {
    if (typeof c.n !== "number" || !Number.isInteger(c.n) || c.n < 0 || c.n > 1_000_000) return null;
    resultados = c.n;
  }

  const filtros = tipo === "BUSQUEDA" ? limpiarFiltros(c.f) : null;
  // Una búsqueda sin filtros no es una búsqueda (es mirar el catálogo).
  if (tipo === "BUSQUEDA" && !filtros) return null;
  // Estos eventos son de una propiedad puntual: sin propiedad no sirven.
  if ((tipo === "VISTA_FICHA" || tipo === "COMPARTIR") && listingId === null) return null;

  const referrerHost = typeof c.r === "string" ? hostDeReferrer(c.r) : null;
  const utmSource = typeof c.u === "string" && c.u.trim() ? c.u.trim().slice(0, 60) : null;

  return {
    tipo: tipo as TipoEvento,
    visitId,
    path: path.slice(0, 300),
    listingId,
    filtros,
    resultados: tipo === "BUSQUEDA" ? resultados : null,
    referrerHost: referrerHost ? referrerHost.slice(0, 200) : null,
    utmSource,
  };
}
