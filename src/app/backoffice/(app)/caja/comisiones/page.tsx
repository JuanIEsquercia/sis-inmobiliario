import Link from "next/link";
import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getRentalCommissions, agentLabel } from "@/lib/caja";
import { clientLabel } from "@/lib/alquileres";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const originLabels: Record<string, string> = {
  ALQUILER: "Colocación",
  RENOVACION: "Renovación",
};

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function ComisionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const { items: commissions, total, totalPages } = await getRentalCommissions(cajaOwnerId(profile), page);

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/comisiones" />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Comisión de alquileres</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
            Comisiones por colocación y renovación de alquileres. Suma a la Caja una vez confirmado el cobro.
          </p>
        </div>
        {profile.permissions.includes("administraciones.crear") && (
          <Link
            href="/backoffice/administraciones/nuevo"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground transition-all hover:bg-accent-strong hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm shadow-accent/10 shrink-0"
          >
            Cargar alquiler
          </Link>
        )}
      </div>

      <ResponsiveDataGrid
        isEmpty={commissions.length === 0}
        emptyMessage="Todavía no hay comisiones de alquiler cargadas."
        breakpoint="xl"
        mobileCards={
          <>
            {commissions.map((c) => {
              const cobroState = c.cashMovement
                ? "✓ Cobrada"
                : c.installments.length > 0
                  ? c.installments.every((i) => i.status === "PAGADA")
                    ? "✓ Cobrada"
                    : `${c.installments.filter((i) => i.status === "PAGADA").length}/${c.installments.length} cuotas`
                  : "Pendiente";

              const isCobrada = cobroState.includes("✓");
              const badge = (
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    isCobrada
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                  }`}
                >
                  {cobroState}
                </span>
              );

              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/caja/comisiones/${c.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {c.contract.unit.address}
                      </Link>
                      {badge}
                    </div>
                    <p className="text-xs text-muted truncate">
                      {originLabels[c.origin] ?? c.origin} · {clientLabel(c.contract.tenant)}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="tabular-nums">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        {fmtDate.format(c.earnedAt)}
                      </span>
                      <span className="text-base font-bold text-foreground">
                        {c.currency} {fmtMoney(Number(c.amount))}
                      </span>
                    </div>

                    <MobileDetailModal
                      title={c.contract.unit.address}
                      subtitle={`${originLabels[c.origin] ?? c.origin} · ${clientLabel(c.contract.tenant)}`}
                      badge={badge}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Fecha" value={fmtDate.format(c.earnedAt)} />
                        <DetailRow label="Origen" value={originLabels[c.origin] ?? c.origin} />
                        <DetailRow
                          label="Vendedor"
                          value={c.origin === "RENOVACION" ? "—" : agentLabel(c.vendedorAgent)}
                        />
                        <DetailRow
                          label="Captador"
                          value={c.origin === "RENOVACION" ? "—" : agentLabel(c.captadorAgent)}
                        />
                        <DetailRow label="Monto" value={`${c.currency} ${fmtMoney(Number(c.amount))}`} highlight />
                        <DetailRow label="Cobro" value={cobroState} />
                      </div>
                      <Link
                        href={`/backoffice/caja/comisiones/${c.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir detalle de comisión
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
                <th>Fecha</th>
                <th>Contrato</th>
                <th>Origen</th>
                <th>Vendedor</th>
                <th>Captador</th>
                <th className="text-right">Monto</th>
                <th className="text-right">Cobro</th>
              </tr>
            </thead>
            <tbody>
              {commissions.map((c) => (
                <tr key={c.id}>
                  <td className="text-muted whitespace-nowrap">{fmtDate.format(c.earnedAt)}</td>
                  <td>
                    <Link
                      href={`/backoffice/caja/comisiones/${c.id}`}
                      className="font-semibold text-foreground hover:text-accent hover:underline"
                    >
                      {c.contract.unit.address}
                    </Link>
                    <span className="block text-xs text-muted">{clientLabel(c.contract.tenant)}</span>
                  </td>
                  <td className="text-muted whitespace-nowrap">{originLabels[c.origin] ?? c.origin}</td>
                  <td className="text-muted">
                    {c.origin === "RENOVACION" ? "—" : agentLabel(c.vendedorAgent)}
                  </td>
                  <td className="text-muted">
                    {c.origin === "RENOVACION" ? "—" : agentLabel(c.captadorAgent)}
                  </td>
                  <td className="text-right font-bold text-foreground whitespace-nowrap">
                    {c.currency} {fmtMoney(Number(c.amount))}
                  </td>
                  <td className="text-right text-xs font-semibold text-muted whitespace-nowrap">
                    {c.cashMovement
                      ? "✓ Cobrada"
                      : c.installments.length > 0
                        ? c.installments.every((i) => i.status === "PAGADA")
                          ? "✓ Cobrada"
                          : `${c.installments.filter((i) => i.status === "PAGADA").length}/${c.installments.length} cuotas cobradas`
                        : "Pendiente"}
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
