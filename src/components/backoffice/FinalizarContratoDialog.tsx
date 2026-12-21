"use client";

import { useRef } from "react";
import { ActionForm } from "./ActionForm";
import { DatePicker } from "./DatePicker";
import type { ResultadoAccion } from "@/lib/accion";

// Finalizar o rescindir un contrato administrado. Antes era un <select>
// con "Finalizar" ya elegido y un botón "Aplicar" al lado, en cada fila
// del listado: un clic cerraba el contrato con fecha de hoy y borraba sus
// liquidaciones pendientes futuras (auditoría ERP-03). Ahora es un paso
// deliberado: se elige qué pasó (sin opción por defecto), la fecha
// efectiva, y se ve antes qué consecuencias tiene.
export function FinalizarContratoDialog({
  action,
  contrato,
  triggerLabel = "Finalizar…",
  triggerClassName,
}: {
  action: (formData: FormData) => Promise<ResultadoAccion>;
  // "N° 46 · 307 — Córdoba 1050 2°"
  contrato: string;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className={
          triggerClassName ??
          "rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-foreground cursor-pointer"
        }
      >
        {triggerLabel}
      </button>

      <dialog
        ref={dialogRef}
        className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
      >
        <ActionForm
          action={action}
          mensajeExito="Contrato cerrado"
          onExito={() => dialogRef.current?.close()}
          className="flex flex-col gap-4 p-6"
        >
          <div>
            <h3 className="text-base font-bold leading-snug">Cerrar el contrato</h3>
            <p className="mt-0.5 text-xs text-muted">Contrato {contrato}</p>
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-xs font-semibold text-foreground/80">¿Qué pasó? *</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="status" value="FINALIZADO" required />
              Finalizó (venció el plazo)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="status" value="RESCINDIDO" required />
              Se rescindió antes de tiempo
            </label>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80">Fecha efectiva (entrega de llaves) *</label>
            <DatePicker name="terminatedAt" defaultValue={hoy} required />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80">Notas</label>
            <input name="terminationReason" className="field" placeholder="Opcional. Ej.: entregó llaves el día pactado" />
          </div>

          <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-foreground/80">
            El contrato deja de estar activo y se <strong>borran las liquidaciones pendientes que vencen después de esa
            fecha</strong>. Las enviadas, con pagos o cobradas no se tocan. No se puede deshacer desde el sistema.
          </p>

          <div className="flex items-center justify-end gap-3 border-t border-border/50 pt-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-xl border border-border/60 px-4 py-2 text-xs font-semibold hover:bg-surface/80 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer"
            >
              Cerrar contrato
            </button>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
