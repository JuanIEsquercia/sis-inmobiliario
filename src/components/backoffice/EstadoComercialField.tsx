"use client";

import { useState } from "react";
import type { ListingStatus } from "@/generated/prisma/enums";

// Estado comercial de la ficha, con un control para cuando vuelve al
// sitio: una alquilada, vendida o suspendida que pasa a Disponible o
// Reservada casi siempre vuelve con otro precio, y es fácil olvidarse de
// actualizarlo. Pide confirmar que se revisó y, en las fichas propias,
// deja cargar el precio nuevo ahí mismo. El servidor exige lo mismo
// (actualizarDatosInternos), esto es solo la parte visible.

export function EstadoComercialField({
  estados,
  noPublicables,
  estadoActual,
  precioActual,
  monedaActual,
  esPropia,
  descripcionConMontos,
}: {
  // Vienen del servidor: lib/propiedades.ts usa Prisma y no se puede
  // importar desde el navegador.
  estados: { value: ListingStatus; label: string }[];
  noPublicables: ListingStatus[];
  estadoActual: ListingStatus;
  precioActual: string; // ya formateado: "$450.000", "USD 47.000", "Consultar"
  monedaActual: string | null;
  esPropia: boolean;
  descripcionConMontos: string[]; // montos escritos a mano en la descripción
}) {
  const [estado, setEstado] = useState<ListingStatus>(estadoActual);
  const vuelveAlSitio = noPublicables.includes(estadoActual) && !noPublicables.includes(estado);

  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-muted">Estado comercial</span>
        <select name="status" value={estado} onChange={(e) => setEstado(e.target.value as ListingStatus)} className="field">
          {estados.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
      </label>

      {vuelveAlSitio && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
          <p>
            Vuelve a publicarse en el sitio. Precio actual: <strong>{precioActual}</strong>.
          </p>
          {esPropia ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">
                Precio nuevo{monedaActual ? ` (${monedaActual})` : ""}, si cambió. Vacío deja el actual.
              </span>
              <input name="precioNuevo" type="number" min={0} step="any" className="field" />
            </label>
          ) : (
            <p className="text-xs text-muted">Esta ficha viene de Adinco: el precio se cambia allá.</p>
          )}
          {descripcionConMontos.length > 0 && (
            <p className="text-xs">
              La descripción tiene montos escritos a mano ({descripcionConMontos.join(", ")}): revisala en Publicación o reemplazalos
              por {"{precio}"}.
            </p>
          )}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" name="precioRevisado" required />
            Revisé el precio
          </label>
        </div>
      )}
    </>
  );
}
