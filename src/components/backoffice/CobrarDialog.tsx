"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "./ActionForm";
import { registrarCobro } from "@/app/backoffice/(app)/administraciones/actions";
import { DatePicker } from "./DatePicker";

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

interface CobrarDialogProps {
  paymentId: number;
  propertyCode: string;
  address: string;
  tenantName: string;
  periodLabel: string;
  currency: string;
  total: number;
  saldo: number;
  // Meses anteriores que el inquilino todavía debe: lo que pague se
  // imputa primero ahí (ver lib/imputacion.ts).
  deudaAnterior?: { periodo: string; saldo: number }[];
}

// Reemplaza el input suelto en la tabla mensual por un diálogo con el
// mismo contexto que tendrías en la ficha completa. Se monta de forma
// diferida (recién al primer clic) y usa `useId()` para no generar miles
// de nodos ocultos ni IDs duplicados entre tarjetas móviles y tabla desktop.
export function CobrarDialog({
  paymentId,
  propertyCode,
  address,
  tenantName,
  periodLabel,
  currency,
  total,
  saldo,
  deudaAnterior = [],
}: CobrarDialogProps) {
  const uid = useId();
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const montoDefault = saldo > 0 ? saldo.toFixed(2) : total.toFixed(2);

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
        className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-surface cursor-pointer transition-colors"
      >
        Cobrar
      </button>

      {mounted && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
        >
          <ActionForm
            action={registrarCobro.bind(null, paymentId)}
            mensajeExito="Cobro registrado"
            onExito={() => dialogRef.current?.close()}
            className="flex flex-col gap-4 p-5 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-4">
              <div>
                <h3 className="text-base font-bold text-foreground leading-snug">
                  Registrar Cobro
                </h3>
                <p className="text-xs text-muted font-medium mt-0.5">
                  {propertyCode} — {address}
                </p>
                <p className="text-xs text-muted/80">
                  {tenantName} · <span className="font-semibold text-foreground/80">{periodLabel}</span>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col justify-center rounded-xl border border-border/50 bg-background/60 p-3 text-sm tabular-nums">
                <span className="text-xs text-muted font-medium">Total liquidación</span>
                <span className="text-base font-bold text-foreground">
                  {currency} {fmtMoney(total)}
                </span>
              </div>
              {saldo < total && (
                <div className="flex flex-col justify-center rounded-xl border border-accent/20 bg-accent-soft/30 p-3 text-sm tabular-nums">
                  <span className="text-xs text-accent font-medium">Saldo pendiente</span>
                  <span className="text-base font-bold text-accent">
                    {currency} {fmtMoney(saldo)}
                  </span>
                </div>
              )}
            </div>

            {deudaAnterior.length > 0 && <AvisoImputacion deuda={deudaAnterior} currency={currency} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-amount`} className="text-xs font-semibold text-foreground/80">
                  Monto cobrado ({currency}) *
                </label>
                <input
                  id={`${uid}-amount`}
                  name="amount"
                  type="number"
                  step="0.01"
                  required
                  defaultValue={montoDefault}
                  className="field"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-fecha`} className="text-xs font-semibold text-foreground/80">
                  Fecha de pago
                </label>
                <DatePicker id={`${uid}-fecha`} name="paidAt" />
              </div>
            </div>

            {/* Dos preguntas distintas: a quién le pagó (propietario directo o
                inmobiliaria) y por qué medio. Antes estaban colapsadas en un
                solo combo y el sistema asumía que la plata pasaba siempre por
                la inmobiliaria. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-destino`} className="text-xs font-semibold text-foreground/80">
                  ¿A quién le pagó? *
                </label>
                <select
                  id={`${uid}-destino`}
                  name="receivedBy"
                  defaultValue="PROPIETARIO"
                  required
                  className="field"
                >
                  <option value="PROPIETARIO">Al propietario (directo)</option>
                  <option value="INMOBILIARIA">A la inmobiliaria</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-medio`} className="text-xs font-semibold text-foreground/80">
                  Medio de cobro *
                </label>
                <select
                  id={`${uid}-medio`}
                  name="method"
                  defaultValue="TRANSFERENCIA"
                  required
                  className="field"
                >
                  <option value="TRANSFERENCIA">Transferencia</option>
                  <option value="EFECTIVO">Efectivo</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-notas`} className="text-xs font-semibold text-foreground/80">
                Notas / Referencia
              </label>
              <input id={`${uid}-notas`} name="notes" className="field" placeholder="Opcional" />
            </div>

            <p className="text-[11px] text-muted leading-relaxed">
              Si le pagó <span className="font-semibold text-foreground">directo al propietario</span>, no hay nada que
              girarle después — lo que queda pendiente es cobrar nuestra comisión. Si le pagó{" "}
              <span className="font-semibold text-foreground">a la inmobiliaria</span>, la comisión ya está en mano y lo
              que queda es girarle el neto.
              <br />
              Si el monto no cubre la totalidad, la liquidación queda en{" "}
              <span className="font-semibold text-foreground">&quot;Parcial&quot;</span> registrando la deuda restante.
            </p>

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
                Confirmar Cobro
              </button>
            </div>
          </ActionForm>
        </dialog>
      )}
    </>
  );
}

// Aviso de que el cobro no va entero a este mes: primero cancela la deuda
// más vieja. Se usa también en la ficha de la liquidación.
export function AvisoImputacion({ deuda, currency }: { deuda: { periodo: string; saldo: number }[]; currency: string }) {
  const total = deuda.reduce((s, d) => s + d.saldo, 0);
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs leading-relaxed">
      <p className="font-semibold text-red-700 dark:text-red-400">El inquilino debe meses anteriores</p>
      <ul className="mt-1 text-foreground/80">
        {deuda.map((d) => (
          <li key={d.periodo} className="flex justify-between gap-3">
            <span>{d.periodo}</span>
            <span className="tabular-nums">
              {currency} {fmtMoney(d.saldo)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-muted">
        Lo que pague se imputa primero a esa deuda ({currency} {fmtMoney(total)}), de la más vieja a la más nueva, y
        recién lo que sobre se aplica a este mes.
      </p>
    </div>
  );
}
