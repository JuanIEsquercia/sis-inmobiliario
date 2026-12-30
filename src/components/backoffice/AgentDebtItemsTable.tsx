"use client";

import { useState } from "react";
import Link from "next/link";
import { PagarDeudaDialog } from "./PagarDeudaDialog";
import { PagarLoteDialog } from "./PagarLoteDialog";
import { ResponsiveDataGrid } from "./ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "./MobileDetailModal";
import type { AgentDebtItem } from "@/lib/agentes";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

function itemKey(item: AgentDebtItem): string {
  return `${item.sourceType}:${item.sourceId}:${item.role}`;
}

// Selección en lote: solo se pueden tildar líneas con saldo pendiente, y
// una vez que hay algo seleccionado, las de otra moneda se deshabilitan
// (la única regla del pago en lote es que todo comparta moneda — ver
// registrarPagoLote). El checkbox de cada fila usa la misma `itemKey`
// que arma el value oculto que lee el server action.
export function AgentDebtItemsTable({
  agentId,
  debtItems,
  canRegistrarPago,
}: {
  agentId: string;
  debtItems: AgentDebtItem[];
  canRegistrarPago: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const selectedItems = debtItems.filter((item) => selected.has(itemKey(item)));
  const selectedCurrency = selectedItems[0]?.currency ?? null;
  const selectedTotal = selectedItems.reduce((sum, item) => sum + item.saldo, 0);

  function toggle(item: AgentDebtItem) {
    setSelected((prev) => {
      const next = new Set(prev);
      const key = itemKey(item);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {canRegistrarPago && selectedItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft/40 px-4 py-3 shadow-xs">
          <p className="text-sm text-foreground tabular-nums">
            <span className="font-bold">{selectedItems.length}</span> seleccionadas ·{" "}
            <span className="font-bold text-accent">
              {selectedCurrency} {fmtMoney(selectedTotal)}
            </span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold hover:bg-background cursor-pointer transition-colors"
            >
              Deseleccionar
            </button>
            <PagarLoteDialog
              agentId={agentId}
              items={selectedItems}
              currency={selectedCurrency ?? ""}
              total={selectedTotal}
            />
          </div>
        </div>
      )}

      <ResponsiveDataGrid
        isEmpty={debtItems.length === 0}
        emptyMessage="Sin operaciones todavía."
        breakpoint="xl"
        mobileCards={
          <>
            {debtItems.map((item) => {
              const key = itemKey(item);
              const isSelected = selected.has(key);
              const disabled =
                item.saldo <= 0 ||
                (selectedCurrency !== null && item.currency !== selectedCurrency && !isSelected);

              return (
                <div
                  key={key}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border bg-surface p-4 shadow-xs transition-colors ${
                    isSelected ? "border-accent/60 bg-accent-soft/15" : "border-border/60"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {canRegistrarPago && item.saldo > 0 && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={disabled}
                        onChange={() => toggle(item)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-accent cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={`Seleccionar ${item.description}`}
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={item.href}
                          className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                        >
                          {item.description}
                        </Link>
                        {item.saldo > 0 ? (
                          <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
                            Pendiente
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                            Pagado
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted">
                        {fmtDate.format(item.date)} · {item.sourceLabel} · {item.roleLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="tabular-nums">
                      <span className="block text-[10px] uppercase tracking-wider text-muted">
                        {item.saldo > 0 ? "Saldo pendiente" : "Devengado"}
                      </span>
                      <span className={`text-sm font-bold ${item.saldo > 0 ? "text-accent" : "text-foreground"}`}>
                        {item.currency} {fmtMoney(item.saldo > 0 ? item.saldo : item.amount)}
                      </span>
                    </div>

                    <MobileDetailModal
                      title={item.description}
                      subtitle={`${fmtDate.format(item.date)} · ${item.sourceLabel}`}
                      triggerLabel={canRegistrarPago && item.saldo > 0 ? "Detalle / Pagar" : "Detalle"}
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Fecha" value={fmtDate.format(item.date)} />
                        <DetailRow label="Origen" value={item.sourceLabel} />
                        <DetailRow label="Rol" value={item.roleLabel} />
                        <DetailRow label="Devengado" value={`${item.currency} ${fmtMoney(item.amount)}`} />
                        <DetailRow
                          label="Saldo"
                          value={item.saldo > 0 ? `${item.currency} ${fmtMoney(item.saldo)}` : "Pagado"}
                          highlight
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canRegistrarPago && item.saldo > 0 && (
                          <PagarDeudaDialog
                            agentId={agentId}
                            sourceType={item.sourceType}
                            sourceId={item.sourceId}
                            role={item.role}
                            sourceLabel={item.sourceLabel}
                            roleLabel={item.roleLabel}
                            description={item.description}
                            currency={item.currency}
                            amount={item.amount}
                            saldo={item.saldo}
                          />
                        )}
                        <Link
                          href={item.href}
                          className="flex-1 inline-flex items-center justify-center rounded-xl border border-border bg-surface px-4 py-2 text-xs font-bold text-foreground hover:bg-background transition-colors"
                        >
                          Ver operación
                        </Link>
                      </div>
                    </MobileDetailModal>
                  </div>
                </div>
              );
            })}
          </>
        }
        table={
          <table className="bo-table">
            <thead>
              <tr>
                {canRegistrarPago && <th className="w-8"></th>}
                <th>Fecha</th>
                <th>Origen</th>
                <th>Rol</th>
                <th>Operación</th>
                <th className="text-right">Devengado</th>
                <th className="text-right">Saldo</th>
                {canRegistrarPago && <th className="text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {debtItems.map((item) => {
                const key = itemKey(item);
                const isSelected = selected.has(key);
                const disabled = item.saldo <= 0 || (selectedCurrency !== null && item.currency !== selectedCurrency && !isSelected);
                return (
                  <tr key={key}>
                    {canRegistrarPago && (
                      <td>
                        {item.saldo > 0 && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={disabled}
                            onChange={() => toggle(item)}
                            className="h-4 w-4 accent-accent cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          />
                        )}
                      </td>
                    )}
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(item.date)}</td>
                    <td className="text-muted">{item.sourceLabel}</td>
                    <td className="text-muted">{item.roleLabel}</td>
                    <td>
                      <Link href={item.href} className="font-medium text-foreground hover:text-accent hover:underline">
                        {item.description}
                      </Link>
                    </td>
                    <td className="text-right text-foreground whitespace-nowrap">
                      {item.currency} {fmtMoney(item.amount)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {item.saldo > 0 ? (
                        <span className="font-semibold text-accent">
                          {item.currency} {fmtMoney(item.saldo)}
                        </span>
                      ) : (
                        <span className="text-muted">Pagado</span>
                      )}
                    </td>
                    {canRegistrarPago && (
                      <td className="text-right">
                        {item.saldo > 0 && (
                          <PagarDeudaDialog
                            agentId={agentId}
                            sourceType={item.sourceType}
                            sourceId={item.sourceId}
                            role={item.role}
                            sourceLabel={item.sourceLabel}
                            roleLabel={item.roleLabel}
                            description={item.description}
                            currency={item.currency}
                            amount={item.amount}
                            saldo={item.saldo}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
      />
    </div>
  );
}
