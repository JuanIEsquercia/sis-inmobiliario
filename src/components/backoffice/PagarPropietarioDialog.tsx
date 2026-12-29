"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "./ActionForm";
import { registrarPagoPropietario } from "@/app/backoffice/(app)/administraciones/actions";
import { DatePicker } from "./DatePicker";

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

interface PagarPropietarioDialogProps {
  paymentId: number;
  propertyCode: string;
  address: string;
  ownerName: string;
  periodLabel: string;
  currency: string;
  netAmount: number;
}

export function PagarPropietarioDialog({
  paymentId,
  propertyCode,
  address,
  ownerName,
  periodLabel,
  currency,
  netAmount,
}: PagarPropietarioDialogProps) {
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
        className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface cursor-pointer transition-colors"
      >
        Pagar a propietario
      </button>

      {mounted && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
        >
          <ActionForm
            action={registrarPagoPropietario.bind(null, paymentId)}
            mensajeExito="Pago al propietario registrado"
            onExito={() => dialogRef.current?.close()}
            className="flex flex-col gap-4 p-5 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-4">
              <div>
                <h3 className="text-base font-bold text-foreground leading-snug">
                  Pagar Neto a Propietario
                </h3>
                <p className="text-xs text-muted font-medium mt-0.5">{propertyCode} — {address}</p>
                <p className="text-xs text-muted/80">
                  {ownerName} · <span className="font-semibold text-foreground/80">{periodLabel}</span>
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

            <div className="flex flex-col justify-center rounded-xl border border-border/50 bg-background/60 p-4 text-sm tabular-nums">
              <span className="text-xs text-muted font-medium">Monto Neto a Entregar</span>
              <span className="text-lg font-bold text-accent">
                {currency} {fmtMoney(netAmount)}
              </span>
            </div>

            <div className="flex flex-col gap-3.5 w-full">
              <div className="flex flex-col gap-1.5 w-full">
                <label htmlFor={`${uid}-fecha`} className="text-xs font-semibold text-foreground/80">
                  Fecha del pago
                </label>
                <DatePicker id={`${uid}-fecha`} name="ownerPaidAt" />
              </div>
              <div className="flex flex-col gap-1.5 w-full">
                <label htmlFor={`${uid}-medio`} className="text-xs font-semibold text-foreground/80">
                  Medio de pago *
                </label>
                <select
                  id={`${uid}-medio`}
                  name="method"
                  defaultValue="TRANSFERENCIA"
                  required
                  className="field w-full"
                >
                  <option value="EFECTIVO" className="bg-surface text-foreground">Efectivo</option>
                  <option value="TRANSFERENCIA" className="bg-surface text-foreground">Transferencia</option>
                </select>
              </div>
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
