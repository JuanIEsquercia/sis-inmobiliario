"use client";

import { useState } from "react";
import { FormWithFeedback } from "./FormWithFeedback";
import type { ActionResult } from "@/app/backoffice/(app)/usuarios/actions";

interface Props {
  currency: string;
  /** Alquiler con el que se cargó el contrato (antes de cualquier actualización). */
  inicialActual: string;
  /** Cuántas actualizaciones tiene aplicadas: se revierten todas. */
  actualizaciones: number;
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
}

// "Corregir alquiler inicial" de la ficha del contrato (solo ADMIN).
// Arranca colapsado, igual que EditableActualizacionCard: es para
// arreglar un error de carga, no algo para tocar seguido. El tilde
// obligatorio hace de confirmación: obliga a leer qué va a pasar con las
// actualizaciones antes de guardar.
export function CorregirAlquilerInicial({ currency, inicialActual, actualizaciones, action }: Props) {
  const [abierto, setAbierto] = useState(false);

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-1 block w-fit text-[11px] font-semibold text-accent hover:underline cursor-pointer"
      >
        Corregir alquiler inicial
      </button>
    );
  }

  return (
    <FormWithFeedback
      action={action}
      submitLabel="Corregir"
      pendingLabel="Corrigiendo..."
      className="mt-2 flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs font-normal"
    >
      <p className="text-muted">
        Para cuando el contrato se cargó con un monto equivocado. Se cargó con{" "}
        <strong className="text-foreground">
          {currency} {inicialActual}
        </strong>
        .
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor="alquiler-inicial" className="text-muted">
          Alquiler inicial correcto ({currency})
        </label>
        <input id="alquiler-inicial" name="rentAmount" type="number" step="0.01" min="0.01" required className="field max-w-48" />
      </div>
      <ul className="list-disc pl-4 text-muted">
        <li>Se pone ese valor en el contrato y en todas sus liquidaciones sin cobrar o saldadas antes del sistema.</li>
        {actualizaciones > 0 && (
          <li>
            <strong className="text-foreground">
              Se revierten las {actualizaciones} actualización(es) aplicadas.
            </strong>{" "}
            Después hay que volver a aplicarlas desde Actualizaciones, y se recalculan sobre el valor correcto.
          </li>
        )}
        <li>Si alguna liquidación ya se cobró o se envió en el sistema, no se hace nada y se avisa.</li>
      </ul>
      <label className="flex items-start gap-2 text-foreground">
        <input type="checkbox" required className="mt-0.5" />
        <span>Entiendo lo que va a cambiar.</span>
      </label>
      <button
        type="button"
        onClick={() => setAbierto(false)}
        className="w-fit text-[11px] text-muted underline hover:text-foreground cursor-pointer"
      >
        Cancelar
      </button>
    </FormWithFeedback>
  );
}
