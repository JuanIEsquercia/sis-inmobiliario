import Link from "next/link";
import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getAppraisals } from "@/lib/caja";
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

export default async function TasacionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const { items: appraisals, total, totalPages } = await getAppraisals(q, cajaOwnerId(profile), page);

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/tasaciones" />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Tasaciones</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
            Registro y seguimiento de tasaciones comerciales y residenciales. El cobro se confirma en la ficha de cada una.
          </p>
        </div>
        {profile.permissions.includes("caja.tasaciones.crear") && (
          <Link
            href="/backoffice/caja/tasaciones/nueva"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground transition-all hover:bg-accent-strong hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm shadow-accent/10 shrink-0"
          >
            Nueva tasación
          </Link>
        )}
      </div>

      <form className="max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por código o dirección..." />
      </form>

      <ResponsiveDataGrid
        isEmpty={appraisals.length === 0}
        emptyMessage={q ? "No se encontraron tasaciones con esa búsqueda." : "Todavía no hay tasaciones cargadas."}
        breakpoint="lg"
        mobileCards={
          <>
            {appraisals.map((a) => {
              const reparto = a.vendedorAgent
                ? `50/50 — ${a.vendedorAgent.firstName} ${a.vendedorAgent.lastName}`
                : "100% Inmobiliaria";
              const badge = (
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    a.cashMovement
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                  }`}
                >
                  {a.cashMovement ? "✓ Cobrada" : "Pendiente"}
                </span>
              );

              return (
                <div
                  key={a.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/caja/tasaciones/${a.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {a.unit.address}
                      </Link>
                      {badge}
                    </div>
                    <p className="text-xs text-muted truncate">
                      <span className="font-mono font-semibold text-accent">{a.unit.propertyCode}</span> · {reparto}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="tabular-nums">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        {fmtDate.format(a.completedAt)}
                      </span>
                      <span className="text-base font-bold text-foreground">
                        {a.currency} {fmtMoney(Number(a.amount))}
                      </span>
                    </div>

                    <MobileDetailModal
                      title={a.unit.address}
                      subtitle={`${a.unit.propertyCode} · ${fmtDate.format(a.completedAt)}`}
                      badge={badge}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Código" value={a.unit.propertyCode} />
                        <DetailRow label="Fecha" value={fmtDate.format(a.completedAt)} />
                        <DetailRow label="Reparto" value={reparto} />
                        <DetailRow label="Monto" value={`${a.currency} ${fmtMoney(Number(a.amount))}`} highlight />
                        <DetailRow label="Cobro" value={a.cashMovement ? "✓ Cobrada" : "Pendiente"} />
                      </div>
                      <Link
                        href={`/backoffice/caja/tasaciones/${a.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir ficha de tasación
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
                <th>Reparto</th>
                <th className="text-right">Monto</th>
                <th className="text-right">Cobro</th>
              </tr>
            </thead>
            <tbody>
              {appraisals.map((a) => (
                <tr key={a.id}>
                  <td className="text-muted whitespace-nowrap">{fmtDate.format(a.completedAt)}</td>
                  <td>
                    <Link href={`/backoffice/caja/tasaciones/${a.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                      <span className="font-mono text-accent">{a.unit.propertyCode}</span> — {a.unit.address}
                    </Link>
                  </td>
                  <td className="text-muted">
                    {a.vendedorAgent ? `50/50 — ${a.vendedorAgent.firstName} ${a.vendedorAgent.lastName}` : "100% inmobiliaria"}
                  </td>
                  <td className="text-right font-bold text-foreground whitespace-nowrap">
                    {a.currency} {fmtMoney(Number(a.amount))}
                  </td>
                  <td className="text-right text-xs font-semibold text-muted whitespace-nowrap">
                    {a.cashMovement ? "✓ Cobrada" : "Pendiente"}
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
