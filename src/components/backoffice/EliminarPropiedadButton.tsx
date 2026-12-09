"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { eliminarPropiedad } from "@/app/backoffice/(app)/propiedades/actions";
import { useAvisos } from "./Avisos";

// Botón para borrar una ficha cargada por error (solo ADMIN, ver
// eliminarPropiedad). Pide confirmación con el código a la vista y, si
// sale bien, vuelve al listado: la ficha ya no existe.
export function EliminarPropiedadButton({ listingId, codigo }: { listingId: number; codigo: string | null }) {
  const avisos = useAvisos();
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();

  function eliminar() {
    const cual = codigo ? `la propiedad código ${codigo}` : "esta propiedad";
    if (!confirm(`¿Eliminar ${cual}? Se borra la ficha con sus fotos y no se puede deshacer.`)) return;
    startTransition(async () => {
      const r = await eliminarPropiedad(listingId);
      if (!r.ok) {
        avisos.error(r.error);
        return;
      }
      avisos.exito("Propiedad eliminada");
      router.push("/backoffice/propiedades");
    });
  }

  return (
    <button
      type="button"
      onClick={eliminar}
      disabled={pendiente}
      className="rounded-lg border border-destructive/40 px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
    >
      {pendiente ? "Eliminando..." : "Eliminar ficha"}
    </button>
  );
}
