import Link from "next/link";
import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getSales, agentLabel } from "@/lib/caja";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { SearchField } from "@/components/backoffice/SearchField";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function VentasPage({ searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const { items: sales, total, totalPages } = await getSales(q, cajaOwnerId(profile), page);

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/ventas" />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Ventas Inmobiliarias</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
            Gestión de operaciones de venta cerradas, comisiones y división entre agentes captadores y vendedores.
          </p>
        </div>
        {profile.permissions.includes("caja.ventas.crear") && (
          <Link
            href="/backoffice/caja/ventas/nueva"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground transition-all hover:bg-accent-strong hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm shadow-accent/10 shrink-0"
          >
            Nueva venta
          </Link>
        )}
      </div>

      <form className="max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por propiedad, vendedor o comprador..." />
      </form>

      <ResponsiveDataGrid
        isEmpty={sales.length === 0}
        emptyMessage={q ? "No se encontraron ventas con esa búsqueda." : "Todavía no hay ventas cargadas."}
        breakpoint="lg"
        mobileCards={
          <>
            {sales.map((s) => {
              const amountText = `${s.currency} ${fmtMoney(Number(s.commissionAmount))}`;
              return (
                <div
                  key={s.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/caja/ventas/${s.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {s.unit.address}
                      </Link>
                      <span className="shrink-0 rounded-lg border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted">
                        {fmtDate.format(s.closedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted truncate">
                      <span className="font-mono font-semibold text-accent">{s.unit.propertyCode}</span> · Vend.:{" "}
                      {agentLabel(s.vendedorAgent)}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="tabular-nums">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Comisión acordada
                      </span>
                      <span className="text-base font-bold text-foreground">{amountText}</span>
                    </div>

                    <MobileDetailModal
                      title={s.unit.address}
                      subtitle={`${s.unit.propertyCode} · ${fmtDate.format(s.closedAt)}`}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Código" value={s.unit.propertyCode} />
                        <DetailRow label="Fecha cierre" value={fmtDate.format(s.closedAt)} />
                        <DetailRow label="Vendedor" value={agentLabel(s.vendedorAgent)} />
                        <DetailRow label="Captador" value={agentLabel(s.captadorAgent)} />
                        <DetailRow label="Comisión" value={amountText} highlight />
                      </div>
                      <Link
                        href={`/backoffice/caja/ventas/${s.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir detalle de venta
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
                <th>Propiedad</th>
                <th>Vendedor</th>
                <th>Captador</th>
                <th className="text-right">Comisión</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.id}>
                  <td className="text-muted whitespace-nowrap">{fmtDate.format(s.closedAt)}</td>
                  <td>
                    <Link href={`/backoffice/caja/ventas/${s.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                      <span className="font-mono text-accent">{s.unit.propertyCode}</span> — {s.unit.address}
                    </Link>
                  </td>
                  <td className="text-muted">{agentLabel(s.vendedorAgent)}</td>
                  <td className="text-muted">{agentLabel(s.captadorAgent)}</td>
                  <td className="text-right font-bold text-foreground whitespace-nowrap">
                    {s.currency} {fmtMoney(Number(s.commissionAmount))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} params={{ q }} />
    </div>
  );
}
