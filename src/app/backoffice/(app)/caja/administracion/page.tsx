import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getCashMovements } from "@/lib/caja";
import { getPaymentsPendingFeeConfirmation, paymentBreakdown, clientLabel } from "@/lib/alquileres";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import { confirmarCobroComision } from "../actions";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const monthNames = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const methodLabels: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
};

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function AdministracionCajaPage({ searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const canConfirmar = profile.permissions.includes("caja.administracion.confirmar");

  const [{ items: movements, total, totalPages, totalsByCurrency }, pendientes] = await Promise.all([
    getCashMovements({ source: "ADMINISTRACION", page }, cajaOwnerId(profile)),
    canConfirmar ? getPaymentsPendingFeeConfirmation() : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/administracion" />

      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Comisión de administración</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
          Ingreso por el % de administración de cada liquidación mensual. Se suma a la Caja cuando se confirma
          que la inmobiliaria posee el dinero en mano.
        </p>
      </div>

      {canConfirmar && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Pendientes de confirmar cobro</h2>

          <ResponsiveDataGrid
            isEmpty={pendientes.length === 0}
            emptyMessage="No hay comisiones pagadas por el inquilino esperando confirmación."
            breakpoint="lg"
            mobileCards={
              <>
                {pendientes.map((p) => {
                  const { managementFee } = paymentBreakdown(p.items, p.contract.managementFeePercent);
                  const periodo = `${monthNames[p.periodMonth - 1]} ${p.periodYear}`;
                  const feeText = `${p.currency} ${fmtMoney(managementFee)}`;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-bold text-foreground leading-snug">
                            {p.contract.unit.address}
                          </span>
                          <span className="shrink-0 rounded-lg border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted">
                            {periodo}
                          </span>
                        </div>
                        <p className="text-xs text-muted truncate">
                          <span className="font-mono font-semibold text-accent">{p.contract.unit.propertyCode}</span> ·{" "}
                          {clientLabel(p.contract.owner)}
                        </p>
                      </div>

                      <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                        <div className="tabular-nums">
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">Comisión</span>
                          <span className="text-base font-bold text-foreground">{feeText}</span>
                        </div>
                        <MobileDetailModal
                          title={p.contract.unit.address}
                          subtitle={`${p.contract.unit.propertyCode} · ${periodo}`}
                          triggerLabel="Confirmar"
                        >
                          <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                            <DetailRow label="Período" value={periodo} />
                            <DetailRow label="Propietario" value={clientLabel(p.contract.owner)} />
                            <DetailRow label="Comisión" value={feeText} highlight />
                          </div>
                          <ActionForm
                            mensajeExito="Cobro confirmado"
                            action={confirmarCobroComision.bind(null, p.id)}
                            className="space-y-2 rounded-xl border border-border/50 bg-background/30 p-3.5"
                          >
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">
                              Medio de ingreso
                            </span>
                            <div className="flex items-center gap-2">
                              <select name="method" defaultValue="" className="field flex-1 py-1.5 text-xs" required>
                                <option value="" disabled>Medio…</option>
                                <option value="EFECTIVO">Efectivo</option>
                                <option value="TRANSFERENCIA">Transferencia</option>
                              </select>
                              <button
                                type="submit"
                                className="h-9 px-4 rounded-xl bg-accent text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer shrink-0"
                              >
                                Confirmar
                              </button>
                            </div>
                          </ActionForm>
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
                    <th>Período</th>
                    <th>Unidad</th>
                    <th>Propietario</th>
                    <th className="text-right">Comisión</th>
                    <th className="text-right">Confirmar</th>
                  </tr>
                </thead>
                <tbody>
                  {pendientes.map((p) => {
                    const { managementFee } = paymentBreakdown(p.items, p.contract.managementFeePercent);
                    return (
                      <tr key={p.id}>
                        <td className="text-muted font-medium whitespace-nowrap">
                          {monthNames[p.periodMonth - 1]} {p.periodYear}
                        </td>
                        <td className="font-semibold text-foreground">
                          <span className="font-mono text-accent">{p.contract.unit.propertyCode}</span> — {p.contract.unit.address}
                        </td>
                        <td className="text-muted">{clientLabel(p.contract.owner)}</td>
                        <td className="text-right font-bold text-foreground whitespace-nowrap">
                          {p.currency} {fmtMoney(managementFee)}
                        </td>
                        <td className="text-right">
                          <ActionForm mensajeExito="Cobro confirmado" action={confirmarCobroComision.bind(null, p.id)} className="inline-flex items-center gap-1.5">
                            <select name="method" defaultValue="" className="field w-auto py-1 text-xs" required>
                              <option value="" disabled>Medio…</option>
                              <option value="EFECTIVO">Efectivo</option>
                              <option value="TRANSFERENCIA">Transferencia</option>
                            </select>
                            <button
                              type="submit"
                              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-surface cursor-pointer"
                            >
                              Confirmar
                            </button>
                          </ActionForm>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            }
          />
        </section>
      )}

      {totalsByCurrency.size > 0 && (
        <div className="flex flex-wrap gap-4">
          {[...totalsByCurrency.entries()].map(([currency, sum]) => (
            <div key={currency} className="rounded-2xl border border-border/60 bg-surface px-5 py-3.5 text-sm shadow-xs tabular-nums">
              <span className="text-xs font-semibold text-muted uppercase tracking-wider block">Total Acumulado ({currency})</span>
              <span className="font-extrabold text-foreground text-lg">{currency} {fmtMoney(sum)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Ingresos de Administración Confirmados</h2>

        <ResponsiveDataGrid
          isEmpty={movements.length === 0}
          emptyMessage="Todavía no hay ingresos de administración confirmados."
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
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-foreground leading-snug">{m.description}</p>
                      <p className="text-xs text-muted">
                        {fmtDate.format(m.occurredAt)} · {m.method ? methodLabels[m.method] : "—"}
                      </p>
                    </div>
                    <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                      <span className="text-base font-bold text-foreground tabular-nums">{amountText}</span>
                      <MobileDetailModal title={m.description} subtitle={fmtDate.format(m.occurredAt)} triggerLabel="Detalle">
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Fecha" value={fmtDate.format(m.occurredAt)} />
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
                  <th>Descripción</th>
                  <th>Medio</th>
                  <th className="text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(m.occurredAt)}</td>
                    <td className="font-semibold text-foreground">{m.description}</td>
                    <td className="text-muted whitespace-nowrap">{m.method ? methodLabels[m.method] : "—"}</td>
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
    </div>
  );
}
