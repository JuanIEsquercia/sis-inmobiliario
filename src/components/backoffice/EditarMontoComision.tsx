"use client";

import { useState } from "react";
import { ActionForm } from "./ActionForm";
import type { ResultadoAccion } from "@/lib/accion";

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
const centavos = (n: number) => Math.round(n * 100) / 100;

export interface EsquemaReparto {
  reservaPercent: number;
  agenteFijoPercent: number;
  vendedorPercent: number;
  captadorPercent: number;
}

// Lo que ya se le pagó a cada rol por esta comisión (AgentDebtPayment).
export interface PagoPorRol {
  role: "VENDEDOR" | "CAPTADOR" | "AGENTE_FIJO";
  agente: string;
  pagado: number;
}

const rolLabel: Record<PagoPorRol["role"], string> = {
  VENDEDOR: "Vendedor",
  CAPTADOR: "Captador",
  AGENTE_FIJO: "Agente fijo",
};

// Formulario para corregir el monto de una comisión de alquiler ya
// cargada. Muestra en vivo cómo queda el reparto y si a algún agente le
// queda pagado de más. Es solo una vista previa: el cálculo que se guarda
// lo hace el servidor (actualizarMontoComisionAlquiler, con Decimal).
export function EditarMontoComision({
  action,
  currency,
  montoActual,
  esquema,
  vendedorPresente,
  captadorPresente,
  pagos,
  cuotasPendientes,
}: {
  action: (formData: FormData) => Promise<ResultadoAccion>;
  currency: string;
  montoActual: number;
  // null: se cargó sin esquema (o es una renovación) — no hay reparto.
  esquema: EsquemaReparto | null;
  vendedorPresente: boolean;
  captadorPresente: boolean;
  pagos: PagoPorRol[];
  cuotasPendientes: number;
}) {
  const [texto, setTexto] = useState(String(montoActual));
  const monto = Number(texto) || 0;

  const reparto = esquema
    ? (() => {
        const reserva = centavos((monto * esquema.reservaPercent) / 100);
        const agenteFijo = centavos((monto * esquema.agenteFijoPercent) / 100);
        const resto = monto - reserva - agenteFijo;
        const vendedor = vendedorPresente ? centavos((resto * esquema.vendedorPercent) / 100) : 0;
        const captador = captadorPresente ? centavos((resto * esquema.captadorPercent) / 100) : 0;
        return { reserva, agenteFijo, vendedor, captador, agencia: centavos(resto - vendedor - captador) };
      })()
    : null;

  const corresponde = (role: PagoPorRol["role"]) =>
    !reparto ? 0 : role === "VENDEDOR" ? reparto.vendedor : role === "CAPTADOR" ? reparto.captador : reparto.agenteFijo;
  const pagadosDeMas = reparto
    ? pagos
        .map((p) => ({ ...p, corresponde: corresponde(p.role), deMas: centavos(p.pagado - corresponde(p.role)) }))
        .filter((p) => p.deMas > 0)
    : [];

  const cambio = monto > 0 && monto !== montoActual;

  return (
    <ActionForm mensajeExito="Monto de la comisión actualizado" action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 max-w-xs">
        <label htmlFor="monto-comision" className="text-xs font-semibold text-foreground/80">
          Monto nuevo ({currency}) *
        </label>
        <input
          id="monto-comision"
          name="amount"
          type="number"
          step="0.01"
          min="0.01"
          required
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="field"
        />
      </div>

      {cambio && reparto && (
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-lg border border-border bg-surface/40 p-3 text-xs tabular-nums">
          <dt className="text-muted">Fondo de reserva ({esquema!.reservaPercent}%)</dt>
          <dd className="text-right text-foreground">{fmt(reparto.reserva)}</dd>
          <dt className="text-muted">Agente fijo ({esquema!.agenteFijoPercent}%)</dt>
          <dd className="text-right text-foreground">{fmt(reparto.agenteFijo)}</dd>
          <dt className="text-muted">Vendedor{vendedorPresente ? "" : " (sin asignar)"}</dt>
          <dd className="text-right text-foreground">{fmt(reparto.vendedor)}</dd>
          <dt className="text-muted">Captador{captadorPresente ? "" : " (sin asignar)"}</dt>
          <dd className="text-right text-foreground">{fmt(reparto.captador)}</dd>
          <dt className="border-t border-border pt-1 font-medium text-foreground">Inmobiliaria</dt>
          <dd className="border-t border-border pt-1 text-right font-medium text-foreground">{fmt(reparto.agencia)}</dd>
        </dl>
      )}

      {cambio && cuotasPendientes > 0 && (
        <p className="max-w-xl rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-foreground/80">
          Se borra el cronograma de cobro ({cuotasPendientes} {cuotasPendientes === 1 ? "cuota pendiente" : "cuotas pendientes"}):
          se armó para el monto anterior. Después de guardar, cargá el cobro de nuevo con el monto nuevo.
        </p>
      )}

      {cambio && pagadosDeMas.length > 0 && (
        <div className="max-w-xl rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-xs leading-relaxed">
          <p className="font-semibold text-red-700 dark:text-red-400">Con este monto, hay agentes con pagos de más</p>
          <ul className="mt-1 text-foreground/80 tabular-nums">
            {pagadosDeMas.map((p) => (
              <li key={p.role}>
                {rolLabel[p.role]} ({p.agente}): se le pagó {fmt(p.pagado)}, le corresponde {fmt(p.corresponde)} —{" "}
                <strong>
                  {currency} {fmt(p.deMas)} de más
                </strong>
              </li>
            ))}
          </ul>
          <label className="mt-2 flex items-start gap-2 text-foreground">
            <input type="checkbox" name="ajustarPagos" className="mt-0.5 accent-accent" />
            <span>
              Ajustar esos pagos a lo que le corresponde ahora. Marcalo si la plata de más en realidad no se pagó. Si
              no lo marcás, los pagos quedan como están y ese agente queda con saldo a favor de la inmobiliaria.
            </span>
          </label>
        </div>
      )}

      <button
        type="submit"
        disabled={!cambio}
        className="w-fit rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-surface cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
      >
        Guardar monto
      </button>
    </ActionForm>
  );
}
