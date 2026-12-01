import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { clasificarOrigen, detectarDispositivo, detectarSistema, esBot, validarEvento } from "@/lib/eventos";

// Recepción de eventos anónimos del sitio público (docs/plan-metricas.md).
// La llama src/lib/eventos-cliente.ts con navigator.sendBeacon.
//
// Siempre responde 204 y nunca un error: el navegador no espera nada de
// vuelta, y a quien mande basura no le sirve saber por qué se descartó.
// Si la base falla, el evento se pierde y la página sigue como si nada.

const TAMANO_MAX = 4_096;

function sinContenido() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

// Solo se aceptan eventos mandados desde nuestras propias páginas.
function esMismoSitio(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === request.headers.get("host");
    } catch {
      return false;
    }
  }
  return true;
}

// Alguien del equipo con sesión abierta del backoffice (cookie de
// Supabase Auth): sus vueltas por el sitio no son demanda real.
function esDelEquipo(request: NextRequest): boolean {
  return request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
}

export async function POST(request: NextRequest) {
  try {
    const userAgent = request.headers.get("user-agent");
    if (esBot(userAgent)) return sinContenido();
    if (request.headers.get("sec-purpose")?.includes("prefetch")) return sinContenido();
    if (!esMismoSitio(request) || esDelEquipo(request)) return sinContenido();

    const largo = Number(request.headers.get("content-length") ?? 0);
    if (largo > TAMANO_MAX) return sinContenido();
    const texto = await request.text();
    if (texto.length > TAMANO_MAX) return sinContenido();

    let cuerpo: unknown;
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      return sinContenido();
    }

    const evento = validarEvento(cuerpo);
    if (!evento) return sinContenido();

    const origen = clasificarOrigen({
      referrerHost: evento.referrerHost,
      utmSource: evento.utmSource,
      hostPropio: request.headers.get("host")?.split(":")[0] ?? null,
    });

    await prisma.siteEvent.create({
      data: {
        type: evento.tipo,
        listingId: evento.listingId,
        filters: evento.filtros ?? undefined,
        resultsCount: evento.resultados,
        path: evento.path,
        origin: origen,
        referrerHost: origen === "directo" ? null : evento.referrerHost,
        device: detectarDispositivo(userAgent),
        os: detectarSistema(userAgent),
        visitId: evento.visitId,
      },
    });
  } catch {
    // Propiedad inexistente (clave foránea), base caída, lo que sea: se
    // descarta el evento sin afectar a quien navega.
  }
  return sinContenido();
}
