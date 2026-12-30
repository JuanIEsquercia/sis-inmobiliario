import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getUnits } from "@/lib/alquileres";
import { SearchField } from "@/components/backoffice/SearchField";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function HistorialPage({ searchParams }: PageProps) {
  const profile = await requirePermission("historial.ver");
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const { items: units, total, totalPages } = await getUnits(q, page);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Historial de propiedades</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Trazabilidad por unidad — contratos, ventas y tasaciones a lo largo del tiempo, tenga o no una operación
            vigente hoy.
          </p>
        </div>
        {profile.permissions.includes("historial.editar") && (
          <Link
            href="/backoffice/historial/vincular"
            className="inline-flex items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-background transition-colors shadow-xs"
          >
            Vincular con las fichas
          </Link>
        )}
      </div>

      <form className="max-w-md">
        <SearchField defaultValue={q} placeholder="Buscar por código, dirección o localidad..." />
      </form>

      <ResponsiveDataGrid
        isEmpty={units.length === 0}
        emptyMessage={q ? "No se encontraron propiedades con esa búsqueda." : "Todavía no hay propiedades cargadas."}
        breakpoint="lg"
        mobileCards={
          <>
            {units.map((u) => {
              const totalOps = u._count.contracts + u._count.sales + u._count.appraisals;
              return (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/historial/${u.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {u.address}
                      </Link>
                      <span className="shrink-0 rounded-full border border-border/60 bg-background px-2 py-0.5 text-[10px] font-semibold text-muted">
                        {u.propertyCode}
                      </span>
                    </div>
                    {u.city && <p className="text-xs text-muted">{u.city}</p>}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {totalOps === 0 ? (
                        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                          Sin operaciones
                        </span>
                      ) : (
                        <>
                          <span className="rounded-lg bg-background px-2 py-0.5 font-medium text-foreground">
                            {u._count.contracts} cont.
                          </span>
                          <span className="rounded-lg bg-background px-2 py-0.5 font-medium text-foreground">
                            {u._count.sales} vent.
                          </span>
                          <span className="rounded-lg bg-background px-2 py-0.5 font-medium text-foreground">
                            {u._count.appraisals} tas.
                          </span>
                        </>
                      )}
                    </div>

                    <MobileDetailModal
                      title={u.address}
                      subtitle={`${u.propertyCode}${u.city ? ` · ${u.city}` : ""}`}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Código" value={u.propertyCode} />
                        <DetailRow label="Localidad" value={u.city ?? "—"} />
                        <DetailRow label="Contratos" value={u._count.contracts} highlight />
                        <DetailRow label="Ventas" value={u._count.sales} highlight />
                        <DetailRow label="Tasaciones" value={u._count.appraisals} highlight />
                      </div>
                      <Link
                        href={`/backoffice/historial/${u.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Ver trazabilidad completa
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
                <th>Dirección</th>
                <th className="text-right">Contratos</th>
                <th className="text-right">Ventas</th>
                <th className="text-right">Tasaciones</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u) => (
                <tr key={u.id}>
                  <td className="text-muted font-medium">{u.propertyCode}</td>
                  <td>
                    <Link href={`/backoffice/historial/${u.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                      {u.address}
                    </Link>
                    {u.city && <span className="ml-1.5 text-muted">· {u.city}</span>}
                    {u._count.contracts + u._count.sales + u._count.appraisals === 0 && (
                      <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                        Sin operaciones
                      </span>
                    )}
                  </td>
                  <td className="text-right text-muted">{u._count.contracts}</td>
                  <td className="text-right text-muted">{u._count.sales}</td>
                  <td className="text-right text-muted">{u._count.appraisals}</td>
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
