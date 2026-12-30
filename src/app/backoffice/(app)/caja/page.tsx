import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getCashMovements, getCashMovementTotals } from "@/lib/caja";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import type { CashMovementSource } from "@/generated/prisma/client";

const sourceLabels: Record<CashMovementSource, string> = {
  ADMINISTRACION: "Administración",
  COMISION_ALQUILER: "Comisión de alquiler",
  COMISION_RENOVACION: "Comisión de renovación",
  VENTA: "Venta",
  TASACION: "Tasación",
};

const methodLabels: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
};

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function CajaPage({ searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const agentId = cajaOwnerId(profile);

  const [{ items: movements, total, totalPages }, totals] = await Promise.all([
    getCashMovements({ page }, agentId),
    getCashMovementTotals(agentId),
  ]);

  const totalsByCurrency = new Map<string, Map<CashMovementSource, number>>();
  for (const t of totals) {
    if (!totalsByCurrency.has(t.currency)) totalsByCurrency.set(t.currency, new Map());
    totalsByCurrency.get(t.currency)!.set(t.source, Number(t._sum.amount ?? 0));
  }

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja" />

      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Movimientos de Caja</h1>
        <p className="text-xs text-muted mt-1">Resumen general de ingresos, comisiones y movimientos de caja central</p>
      </div>

      {/* Totales Resumidos por Moneda */}
      {totalsByCurrency.size > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[...totalsByCurrency.entries()].map(([currency, bySource]) => {
            const grandTotal = [...bySource.values()].reduce((a, b) => a + b, 0);
            return (
              <div key={currency} className="rounded-2xl border border-border/60 bg-surface p-5 shadow-xs space-y-3 tabular-nums">
                <div className="flex items-center justify-between border-b border-border/40 pb-3">
                  <span className="font-mono font-extrabold text-lg text-accent">{currency}</span>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">Totales Acumulados</span>
                </div>
                <dl className="flex flex-col gap-2 text-xs">
                  {[...bySource.entries()].map(([src, amount]) => (
                    <div key={src} className="flex items-center justify-between py-0.5">
                      <dt className="text-muted font-medium">{sourceLabels[src]}</dt>
                      <dd className="text-foreground font-semibold">{currency} {fmtMoney(amount)}</dd>
                    </div>
                  ))}
                  <div className="mt-1 flex items-center justify-between border-t border-border/60 pt-2.5">
                    <dt className="font-bold text-foreground text-sm">Total General</dt>
                    <dd className="font-extrabold text-foreground text-sm">
                      {currency} {fmtMoney(grandTotal)}
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      )}

      {/* Grid Adaptativo */}
      <ResponsiveDataGrid
        isEmpty={movements.length === 0}
        emptyMessage="No hay movimientos cargados."
        breakpoint="lg"
        mobileCards={
          <>
            {movements.map((m) => {
              const amountText = `${m.currency} ${fmtMoney(Number(m.amount))}`;
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-foreground leading-snug">{m.description}</p>
                      <span className="shrink-0 rounded-lg border border-accent/20 bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                        {sourceLabels[m.source]}
                      </span>
                    </div>
                    <p className="text-xs text-muted">{fmtDate.format(m.occurredAt)}</p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <span className="text-base font-bold text-foreground tabular-nums">{amountText}</span>
                    <MobileDetailModal
                      title={m.description}
                      subtitle={fmtDate.format(m.occurredAt)}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Fecha" value={fmtDate.format(m.occurredAt)} />
                        <DetailRow label="Tipo" value={sourceLabels[m.source]} />
                        <DetailRow label="Medio" value={m.method ? methodLabels[m.method] : "—"} />
                        <DetailRow label="Monto" value={amountText} highlight />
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
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Descripción</th>
                <th className="text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="text-muted whitespace-nowrap">{fmtDate.format(m.occurredAt)}</td>
                  <td className="text-muted whitespace-nowrap">{sourceLabels[m.source]}</td>
                  <td className="font-semibold text-foreground">{m.description}</td>
                  <td className="text-right font-bold text-foreground whitespace-nowrap">
                    {m.currency} {fmtMoney(Number(m.amount))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} />
    </div>
  );
}
