"use client";

import { useEffect, useRef, useState } from "react";
import { ActionForm } from "./ActionForm";
import type { ResultadoAccion } from "@/lib/accion";

const fmtMoney = (n: string | number) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 });
const fmtDia = (iso: string) =>
  new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));
const fmtMes = (iso: string) =>
  new Intl.DateTimeFormat("es-AR", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

export interface DetalleActualizacion {
  codigo: "ICL" | "IPC";
  propertyCode: string;
  currency: string;
  montoActual: string;
  montoNuevo: string;
  porcentaje: string;
  coeficiente: string;
  inicioPeriodo: string; // ISO
  fechaAjuste: string; // ISO
  base: { fecha: string; valor: string };
  final: { fecha: string; valor: string };
  mesesIPC: string[]; // ISO, solo IPC
  cobradasSinActualizar: string[]; // "sep 2026 (pagada)" ...
}

export function AplicarActualizacionDialog({
  action,
  detalle,
}: {
  action: (formData: FormData) => Promise<ResultadoAccion>;
  detalle: DetalleActualizacion;
}) {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const d = detalle;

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
        className="rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer transition-colors"
      >
        Aplicar
      </button>

      {mounted && (
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
        >
          <div className="flex flex-col gap-4 p-5 sm:p-6 text-sm">
            <div>
              <h3 className="text-base font-bold leading-snug">
                Actualización {d.codigo} · {d.propertyCode}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-muted">
                Vigencia {fmtDia(d.fechaAjuste)} · período desde {fmtDia(d.inicioPeriodo)}
              </p>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-border bg-background/40 p-4 text-xs tabular-nums">
              {d.codigo === "ICL" ? (
                <>
                  <dt className="text-muted">ICL al {fmtDia(d.base.fecha)}</dt>
                  <dd className="text-right font-medium">{d.base.valor}</dd>
                  <dt className="text-muted">ICL al {fmtDia(d.final.fecha)}</dt>
                  <dd className="text-right font-medium">{d.final.valor}</dd>
                </>
              ) : (
                <>
                  <dt className="text-muted">IPC incluidos</dt>
                  <dd className="text-right font-medium">
                    {d.mesesIPC.length > 0 ? `${fmtMes(d.mesesIPC[0])} a ${fmtMes(d.mesesIPC.at(-1)!)}` : "—"}
                  </dd>
                  <dt className="text-muted">Nivel {fmtMes(d.base.fecha)}</dt>
                  <dd className="text-right font-medium">{d.base.valor}</dd>
                  <dt className="text-muted">Nivel {fmtMes(d.final.fecha)}</dt>
                  <dd className="text-right font-medium">{d.final.valor}</dd>
                </>
              )}
              <dt className="text-muted">Coeficiente</dt>
              <dd className="text-right font-medium">{d.coeficiente}</dd>
              <dt className="text-muted border-t border-border pt-1.5">Alquiler actual</dt>
              <dd className="text-right border-t border-border pt-1.5">
                {d.currency} {fmtMoney(d.montoActual)}
              </dd>
              <dt className="text-muted">Aumento</dt>
              <dd className="text-right">{d.porcentaje}%</dd>
              <dt className="font-semibold">Alquiler nuevo</dt>
              <dd className="text-right text-base font-bold text-accent">
                {d.currency} {fmtMoney(d.montoNuevo)}
              </dd>
            </dl>

            <p className="text-xs text-muted">
              Se actualizan las liquidaciones desde el {fmtDia(d.fechaAjuste)} que todavía no se cobraron y las saldadas antes del
              sistema.
            </p>

            {d.cobradasSinActualizar.length > 0 && (
              <p className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-xs text-foreground">
                <strong>Atención:</strong> estas liquidaciones ya están cobradas o enviadas con el monto anterior y{" "}
                <strong>no se van a modificar</strong>: {d.cobradasSinActualizar.join(", ")}. La diferencia hay que regularizarla
                aparte.
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-xl border border-border/60 px-4 py-2 text-xs font-semibold hover:bg-surface/80 cursor-pointer"
              >
                Cancelar
              </button>
              <ActionForm action={action} mensajeExito="Actualización aplicada" onExito={() => dialogRef.current?.close()}>
                <button
                  type="submit"
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground shadow-sm hover:bg-accent-strong cursor-pointer"
                >
                  Confirmar y aplicar
                </button>
              </ActionForm>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
