import Link from "next/link";
import { getMoraChargesSummary, getOverduePayments, moraBucketFor } from "@/lib/alquileres";
import { conDesde } from "@/lib/navegacion";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";

// Las fichas que se abren desde acá vuelven a Morosidad (ver lib/navegacion.ts).
const ESTA_PANTALLA = "/backoffice/administraciones/morosidad";

const monthNames = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const bucketOrder = ["1-3", "4-8", "9-15", "16-30", "30+"] as const;
const bucketLabels: Record<(typeof bucketOrder)[number], string> = {
  "1-3": "1 a 3 días",
  "4-8": "4 a 8 días",
  "9-15": "9 a 15 días",
  "16-30": "16 a 30 días",
  "30+": "Más de un mes",
};

export default async function MorosidadPage() {
  const profile = await requirePermission("administraciones.ver");
  const scope = await getContractGroupScope(profile);

  const [{ rows: moraRows, totalsByCurrency: moraTotals }, overdue] = await Promise.all([
    getMoraChargesSummary(scope),
    getOverduePayments(scope),
  ]);

  const bucketCounts: Record<(typeof bucketOrder)[number], number> = {
    "1-3": 0,
    "4-8": 0,
    "9-15": 0,
    "16-30": 0,
    "30+": 0,
  };
  for (const p of overdue) bucketCounts[moraBucketFor(p.daysLate)]++;

  const avgDays = overdue.length > 0 ? overdue.reduce((sum, p) => sum + p.daysLate, 0) / overdue.length : 0;

  const saldoByCurrency = new Map<string, number>();
  for (const p of overdue) saldoByCurrency.set(p.currency, (saldoByCurrency.get(p.currency) ?? 0) + p.saldo);

  return (
    <div className="space-y-8">
      <div>
        <SeccionTabs ruta="/backoffice/administraciones/morosidad" />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Morosidad</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">
          Seguimiento de atrasos vigentes y de los intereses por mora cargados a lo largo del tiempo.
        </p>
      </div>

      {/* Seguimiento de atrasos actuales */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Atrasos vigentes</h2>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {bucketOrder.map((bucket) => (
            <div key={bucket} className="rounded-2xl border border-border/60 bg-surface px-4 py-3 shadow-xs">
              <span className="block text-[11px] font-medium text-muted">{bucketLabels[bucket]}</span>
              <span className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">{bucketCounts[bucket]}</span>
            </div>
          ))}
          <div className="rounded-2xl border border-border/60 bg-surface px-4 py-3 shadow-xs">
            <span className="block text-[11px] font-medium text-muted">Promedio días mora</span>
            <span className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">{avgDays.toFixed(1)}</span>
          </div>
          {[...saldoByCurrency.entries()].map(([currency, total]) => (
            <div key={currency} className="rounded-2xl border border-accent/25 bg-accent-soft/50 px-4 py-3 shadow-xs">
              <span className="block text-[11px] font-semibold text-accent">Adeudado {currency}</span>
              <span className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">{fmtMoney(total)}</span>
            </div>
          ))}
        </div>

        <ResponsiveDataGrid
          isEmpty={overdue.length === 0}
          emptyMessage="No hay liquidaciones vencidas sin cobrar."
          breakpoint="lg"
          mobileCards={
            <>
              {overdue.map((p) => {
                const periodo = `${monthNames[p.periodMonth - 1]} ${p.periodYear}`;
                return (
                  <div
                    key={p.paymentId}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={conDesde(`/backoffice/administraciones/${p.contractId}`, ESTA_PANTALLA)}
                          title="Abrir el contrato"
                          className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                        >
                          {p.address}
                        </Link>
                        <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent tabular-nums">
                          {p.daysLate}d mora
                        </span>
                      </div>
                      <p className="text-xs text-muted truncate">
                        {p.propertyCode} · {p.tenantName}
                      </p>
                    </div>

                    <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                      <div>
                        <Link
                          href={conDesde(`/backoffice/administraciones/${p.contractId}/liquidaciones/${p.paymentId}`, ESTA_PANTALLA)}
                          title="Abrir la liquidación"
                          className="block text-[10px] font-semibold uppercase tracking-wider text-accent hover:underline"
                        >
                          {periodo}
                        </Link>
                        <span className="text-base font-bold text-foreground tabular-nums">
                          {p.currency} {fmtMoney(p.saldo)}
                        </span>
                      </div>
                      <MobileDetailModal
                        title={p.address}
                        subtitle={`${p.propertyCode} · ${periodo}`}
                        badge={
                          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-bold text-accent">
                            {p.daysLate} días
                          </span>
                        }
                        triggerLabel="Detalle"
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Código" value={p.propertyCode} />
                          <DetailRow label="Inquilino" value={p.tenantName} />
                          <DetailRow label="Período" value={periodo} />
                          <DetailRow label="Saldo adeudado" value={`${p.currency} ${fmtMoney(p.saldo)}`} highlight />
                          <DetailRow label="Días de mora" value={`${p.daysLate} días`} />
                        </div>
                        <Link
                          href={conDesde(`/backoffice/administraciones/${p.contractId}/liquidaciones/${p.paymentId}`, ESTA_PANTALLA)}
                          className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                        >
                          Ir a la liquidación
                        </Link>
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
                  <th>Código</th>
                  <th>Unidad</th>
                  <th>Inquilino</th>
                  <th>Período</th>
                  <th className="text-right">Saldo</th>
                  <th>Días de mora</th>
                </tr>
              </thead>
              <tbody>
                {overdue.map((p) => (
                  <tr key={p.paymentId}>
                    <td className="text-muted font-medium">{p.propertyCode}</td>
                    <td>
                      <Link
                        href={conDesde(`/backoffice/administraciones/${p.contractId}`, ESTA_PANTALLA)}
                        title="Abrir el contrato"
                        className="font-semibold text-foreground hover:text-accent hover:underline"
                      >
                        {p.address}
                      </Link>
                    </td>
                    <td className="text-muted">{p.tenantName}</td>
                    <td>
                      <Link
                        href={conDesde(`/backoffice/administraciones/${p.contractId}/liquidaciones/${p.paymentId}`, ESTA_PANTALLA)}
                        title="Abrir la liquidación"
                        className="font-semibold text-accent hover:underline whitespace-nowrap"
                      >
                        {monthNames[p.periodMonth - 1]} {p.periodYear}
                      </Link>
                    </td>
                    <td className="text-right font-semibold text-foreground whitespace-nowrap">
                      {p.currency} {fmtMoney(p.saldo)}
                    </td>
                    <td>
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent">
                        {p.daysLate} días
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />
      </section>

      {/* Intereses por mora cargados */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Intereses por mora cargados</h2>

        {moraRows.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {[...moraTotals.entries()].map(([currency, total]) => (
              <div key={currency} className="rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm shadow-xs">
                <span className="text-xs text-muted">Total {currency}</span>{" "}
                <span className="ml-1 font-bold text-foreground tabular-nums">{fmtMoney(total)}</span>
              </div>
            ))}
          </div>
        )}

        <ResponsiveDataGrid
          isEmpty={moraRows.length === 0}
          emptyMessage="Todavía no se cargó mora en ninguna liquidación."
          breakpoint="lg"
          mobileCards={
            <>
              {moraRows.map((r) => (
                <div
                  key={r.contractId}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={conDesde(`/backoffice/administraciones/${r.contractId}`, ESTA_PANTALLA)}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {r.address}
                      </Link>
                      <span className="shrink-0 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                        {r.periods} {r.periods === 1 ? "mes" : "meses"}
                      </span>
                    </div>
                    <p className="text-xs text-muted truncate">
                      {r.propertyCode} · {r.tenantName}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                    <span className="text-base font-bold text-foreground tabular-nums">
                      {r.currency} {fmtMoney(r.total)}
                    </span>
                    <MobileDetailModal
                      title={r.address}
                      subtitle={r.propertyCode}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Código" value={r.propertyCode} />
                        <DetailRow label="Inquilino" value={r.tenantName} />
                        <DetailRow label="Meses con mora" value={r.periods} />
                        <DetailRow label="Total cargado" value={`${r.currency} ${fmtMoney(r.total)}`} highlight />
                      </div>
                      <Link
                        href={conDesde(`/backoffice/administraciones/${r.contractId}`, ESTA_PANTALLA)}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Ver contrato
                      </Link>
                    </MobileDetailModal>
                  </div>
                </div>
              ))}
            </>
          }
          table={
            <table className="bo-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Unidad</th>
                  <th>Inquilino</th>
                  <th className="text-right">Meses con mora</th>
                  <th className="text-right">Total cargado</th>
                </tr>
              </thead>
              <tbody>
                {moraRows.map((r) => (
                  <tr key={r.contractId}>
                    <td className="text-muted font-medium">{r.propertyCode}</td>
                    <td>
                      <Link
                        href={conDesde(`/backoffice/administraciones/${r.contractId}`, ESTA_PANTALLA)}
                        className="font-semibold text-foreground hover:text-accent hover:underline"
                      >
                        {r.address}
                      </Link>
                    </td>
                    <td className="text-muted">{r.tenantName}</td>
                    <td className="text-right text-muted">{r.periods}</td>
                    <td className="text-right font-semibold text-foreground whitespace-nowrap">
                      {r.currency} {fmtMoney(r.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />
      </section>
    </div>
  );
}
