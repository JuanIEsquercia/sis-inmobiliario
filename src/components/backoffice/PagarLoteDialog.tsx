"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "./ActionForm";
import { registrarPagoLote } from "@/app/backoffice/(app)/agentes/actions";
import { DatePicker } from "./DatePicker";
import type { AgentDebtItem } from "@/lib/agentes";

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

export function PagarLoteDialog({
  agentId,
  items,
  currency,
  total,
}: {
  agentId: string;
  items: AgentDebtItem[];
  currency: string;
  total: number;
}) {
  const uid = useId();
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
        className="rounded-xl bg-accent px-3.5 py-1.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer transition-colors"
      >
        Pagar seleccionadas
      </button>

      {mounted && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
        >
          <ActionForm
            action={registrarPagoLote.bind(null, agentId)}
            mensajeExito="Pagos registrados"
            onExito={() => dialogRef.current?.close()}
            className="flex flex-col gap-4 p-5 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-4">
              <div>
                <h3 className="text-base font-bold text-foreground leading-snug">Pagar {items.length} líneas</h3>
                <p className="text-xs text-muted/80 mt-0.5">
                  Cada una queda registrada por separado, con la misma fecha y medio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="Cerrar"
                className="rounded-lg p-1.5 text-muted hover:text-foreground hover:bg-surface/80 transition-colors cursor-pointer"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <ul className="flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-xl border border-border/50 bg-background/60 p-3 text-xs tabular-nums">
              {items.map((item) => (
                <li key={`${item.sourceType}-${item.sourceId}-${item.role}`} className="flex items-center justify-between gap-3">
                  <span className="truncate text-foreground">
                    {item.description} · <span className="text-muted">{item.roleLabel}</span>
                  </span>
                  <span className="flex-none font-semibold text-foreground">{fmtMoney(item.saldo)}</span>
                </li>
              ))}
            </ul>

            {items.map((item) => (
              <input
                key={`${item.sourceType}-${item.sourceId}-${item.role}`}
                type="hidden"
                name="items"
                value={`${item.sourceType}:${item.sourceId}:${item.role}`}
              />
            ))}

            <div className="flex items-center justify-between rounded-xl border border-accent/20 bg-accent-soft/30 px-4 py-3 text-sm tabular-nums">
              <span className="font-medium text-accent">Total a pagar</span>
              <span className="text-base font-bold text-accent">
                {currency} {fmtMoney(total)}
              </span>
            </div>

            <div className="flex flex-col gap-3.5 w-full">
              <div className="flex flex-col gap-1.5 w-full">
                <label htmlFor={`${uid}-fecha`} className="text-xs font-semibold text-foreground/80">
                  Fecha del pago
                </label>
                <DatePicker id={`${uid}-fecha`} name="paidAt" />
              </div>
              <div className="flex flex-col gap-1.5 w-full">
                <label htmlFor={`${uid}-method`} className="text-xs font-semibold text-foreground/80">
                  Medio de pago *
                </label>
                <select id={`${uid}-method`} name="method" defaultValue="TRANSFERENCIA" required className="field w-full">
                  <option value="EFECTIVO" className="bg-surface text-foreground">Efectivo</option>
                  <option value="TRANSFERENCIA" className="bg-surface text-foreground">Transferencia</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-notas`} className="text-xs font-semibold text-foreground/80">
                Notas / Referencia
              </label>
              <input id={`${uid}-notas`} name="notes" className="field" placeholder="Opcional" />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-xl border border-border/60 px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface/80 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-accent px-5 py-2 text-xs font-bold text-accent-foreground shadow-sm hover:bg-accent-strong transition-all cursor-pointer"
              >
                Confirmar Pago
              </button>
            </div>
          </ActionForm>
        </dialog>
      )}
    </>
  );
}
