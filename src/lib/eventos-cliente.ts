// Envío de eventos del sitio público a /api/eventos (tablero de
// métricas, docs/plan-metricas.md). Solo corre en el navegador.
//
// - Sin cookies: la visita se identifica con un número al azar guardado
//   en sessionStorage, que muere al cerrar la pestaña.
// - De dónde llegó (procedencia y utm_source) se toma una sola vez, al
//   entrar al sitio, y viaja con cada evento de esa visita: después de
//   navegar adentro del sitio la procedencia ya sería el propio sitio.
// - Si el navegador pide "no rastrear" (Do Not Track o Global Privacy
//   Control), no se manda nada.
// - Nunca rompe la página: cualquier error se traga.
import type { FiltrosBusqueda, TipoEvento } from "@/lib/eventos";
import { claveBusqueda } from "@/lib/eventos";

const CLAVE_VISITA = "gp_visita";
const ENDPOINT = "/api/eventos";

interface Visita {
  id: string;
  r: string | null; // procedencia al entrar (solo origen: protocolo y host)
  u: string | null; // utm_source al entrar
  vistas: string[]; // fichas y búsquedas ya contadas en esta visita
}

// Respaldo en memoria si sessionStorage no está disponible (modo
// privado estricto, almacenamiento bloqueado).
let visitaEnMemoria: Visita | null = null;

function noRastrear(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  const w = window as Window & { doNotTrack?: string };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1" || w.doNotTrack === "1";
}

function idAlAzar(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function origenDeReferrer(): string | null {
  try {
    if (!document.referrer) return null;
    return new URL(document.referrer).origin;
  } catch {
    return null;
  }
}

function leerVisita(): { visita: Visita; nueva: boolean } {
  try {
    const guardada = sessionStorage.getItem(CLAVE_VISITA);
    if (guardada) {
      const v = JSON.parse(guardada) as Visita;
      if (v && typeof v.id === "string" && Array.isArray(v.vistas)) return { visita: v, nueva: false };
    }
  } catch {
    // sessionStorage bloqueado o dato corrupto: se usa memoria.
  }
  if (visitaEnMemoria) return { visita: visitaEnMemoria, nueva: false };

  let utm: string | null = null;
  try {
    utm = new URLSearchParams(window.location.search).get("utm_source");
  } catch {
    utm = null;
  }
  const visita: Visita = { id: idAlAzar(), r: origenDeReferrer(), u: utm, vistas: [] };
  guardarVisita(visita);
  return { visita, nueva: true };
}

function guardarVisita(visita: Visita) {
  visitaEnMemoria = visita;
  try {
    sessionStorage.setItem(CLAVE_VISITA, JSON.stringify(visita));
  } catch {
    // Queda en memoria.
  }
}

function enviar(cuerpo: Record<string, unknown>) {
  const json = JSON.stringify(cuerpo);
  try {
    // sendBeacon sobrevive a que la página se cierre o navegue (un clic
    // en WhatsApp abre otra app). Se manda como texto plano para que el
    // navegador no haga una consulta previa (preflight).
    if (typeof navigator.sendBeacon === "function") {
      const ok = navigator.sendBeacon(ENDPOINT, new Blob([json], { type: "text/plain;charset=UTF-8" }));
      if (ok) return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      body: json,
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    // Nunca rompe la página.
  }
}

interface DatosEvento {
  listingId?: number;
  filtros?: FiltrosBusqueda;
  resultados?: number;
}

// Últimos envíos, para no duplicar un doble clic.
const ultimosEnvios = new Map<string, number>();

export function registrarEvento(tipo: TipoEvento, datos: DatosEvento = {}) {
  try {
    if (typeof window === "undefined" || noRastrear()) return;

    const { visita, nueva } = leerVisita();

    // La primera vez en la pestaña se registra la visita, con su origen.
    if (nueva && tipo !== "VISITA") enviarVisita(visita);

    // Fichas y búsquedas se cuentan una vez por visita: volver atrás o
    // pasar de página no es mirar ni buscar de nuevo.
    let claveUnica: string | null = null;
    if (tipo === "VISTA_FICHA" && datos.listingId) claveUnica = `f${datos.listingId}`;
    if (tipo === "BUSQUEDA" && datos.filtros) claveUnica = `b${claveBusqueda(datos.filtros)}`;
    if (claveUnica) {
      if (visita.vistas.includes(claveUnica)) return;
      // Tope para que sessionStorage no crezca sin fin en visitas largas.
      visita.vistas = [...visita.vistas, claveUnica].slice(-200);
      guardarVisita(visita);
    }

    const claveRepetido = `${tipo}:${datos.listingId ?? ""}`;
    const ahora = Date.now();
    if (!claveUnica && ahora - (ultimosEnvios.get(claveRepetido) ?? 0) < 1500) return;
    ultimosEnvios.set(claveRepetido, ahora);

    enviar({
      t: tipo,
      v: visita.id,
      p: window.location.pathname,
      l: datos.listingId,
      f: datos.filtros,
      n: datos.resultados,
      r: visita.r,
      u: visita.u,
    });
  } catch {
    // Nunca rompe la página.
  }
}

function enviarVisita(visita: Visita) {
  enviar({ t: "VISITA", v: visita.id, p: window.location.pathname, r: visita.r, u: visita.u });
}

// Se llama en cada página del sitio: registra la visita la primera vez
// que se entra en la pestaña y no hace nada las siguientes.
export function registrarEntrada() {
  try {
    if (typeof window === "undefined" || noRastrear()) return;
    const { visita, nueva } = leerVisita();
    if (nueva) enviarVisita(visita);
  } catch {
    // Nunca rompe la página.
  }
}
