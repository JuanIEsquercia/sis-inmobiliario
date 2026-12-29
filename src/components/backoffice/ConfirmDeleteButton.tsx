"use client";

import { useEffect, useRef, useState } from "react";
import { ActionForm } from "./ActionForm";
import type { ResultadoAccion } from "@/lib/accion";

// Confirmación genérica antes de una acción destructiva. Se monta recién
// al hacer clic en el botón disparador para no poblar tablas grandes con
// cientos de <dialog> ocultos.
export function ConfirmDeleteButton({
  action,
  triggerLabel = "Eliminar",
  triggerClassName,
  title = "¿Eliminar este registro?",
  description = "Esta acción no se puede deshacer.",
  confirmLabel = "Sí, eliminar",
  mensajeExito = "Eliminado",
}: {
  action: (formData: FormData) => Promise<ResultadoAccion>;
  triggerLabel?: string;
  triggerClassName?: string;
  title?: string;
  description?: string;
  confirmLabel?: string;
  mensajeExito?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (mounted && dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
    }
  }, [mounted]);

  function openDialog() {
    if (mounted) dialogRef.current?.showModal();
    else setMounted(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={
          triggerClassName ??
          "rounded-lg border border-border px-3 py-1.5 text-xs text-muted hover:bg-surface hover:text-destructive cursor-pointer transition-colors"
        }
      >
        {triggerLabel}
      </button>

      {mounted && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
        >
          <div className="flex flex-col gap-5 p-6">
            <div>
              <h3 className="text-base font-bold text-foreground leading-snug">{title}</h3>
              <p className="text-sm text-muted mt-1.5">{description}</p>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-xl border border-border/60 px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface/80 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <ActionForm action={action} mensajeExito={mensajeExito} onExito={() => dialogRef.current?.close()}>
                <button
                  type="submit"
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground shadow-sm hover:bg-accent-strong transition-all cursor-pointer"
                >
                  {confirmLabel}
                </button>
              </ActionForm>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
