"use client";

import { useEffect } from "react";
import { registrarEntrada, registrarEvento } from "@/lib/eventos-cliente";
import type { FiltrosBusqueda } from "@/lib/eventos";

// Medición anónima del sitio público (docs/plan-metricas.md). No dibuja
// nada.

// Va una vez en el layout del sitio: registra la entrada y escucha los
// clics en cualquier elemento marcado con data-evento, así los botones
// (que en su mayoría son de Server Components) no necesitan volverse
// componentes de cliente para medirse.
//
//   data-evento="whatsapp" | "compartir"
//   data-evento-propiedad="{id}" en un contenedor: la propiedad del clic
export function MetricasSitio() {
  useEffect(() => {
    registrarEntrada();

    function onClick(e: MouseEvent) {
      const destino = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-evento]") : null;
      if (!destino) return;
      const tipo = destino.dataset.evento;
      const contenedor = destino.closest<HTMLElement>("[data-evento-propiedad]");
      const id = contenedor ? Number(contenedor.dataset.eventoPropiedad) : NaN;
      const listingId = Number.isInteger(id) && id > 0 ? id : undefined;
      if (tipo === "whatsapp") registrarEvento("CLIC_WHATSAPP", { listingId });
      else if (tipo === "compartir" && listingId) registrarEvento("COMPARTIR", { listingId });
    }

    // Fase de captura: se registra aunque el botón corte la propagación.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}

export function RegistrarVistaFicha({ listingId }: { listingId: number }) {
  useEffect(() => {
    registrarEvento("VISTA_FICHA", { listingId });
  }, [listingId]);
  return null;
}

export function RegistrarBusqueda({ filtros, resultados }: { filtros: FiltrosBusqueda | null; resultados: number }) {
  // La clave como dependencia (no el objeto): el objeto es nuevo en cada
  // render y dispararía el efecto de más.
  const clave = filtros ? JSON.stringify(filtros) : null;
  useEffect(() => {
    if (!clave) return;
    registrarEvento("BUSQUEDA", { filtros: JSON.parse(clave) as FiltrosBusqueda, resultados });
  }, [clave, resultados]);
  return null;
}
