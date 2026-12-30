import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getBudgets, creatorLabel, budgetTotalsByCurrency, formatBudgetTotals, itemsByRecipient } from "@/lib/presupuestos";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { SearchField } from "@/components/backoffice/SearchField";
import { ConfirmDeleteButton } from "@/components/backoffice/ConfirmDeleteButton";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import { eliminarPresupuesto } from "./actions";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });

const typeLabels: Record<string, string> = {
  ALQUILER: "Alquiler",
  VENTA: "Venta",
};

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function PresupuestosPage({ searchParams }: PageProps) {
  const profile = await requirePermission("presupuestos.ver");
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const { items: budgets, total, totalPages } = await getBudgets(q, page);
  const canManage = profile.permissions.includes("presupuestos.crear");

  return (
    <div className="space-y-6">
      <div>
        <SeccionTabs ruta="/backoffice/presupuestos" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Presupuestos</h1>
          {profile.permissions.includes("presupuestos.crear") && (
            <Link
              href="/backoffice/presupuestos/nuevo"
              className="inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground shadow-sm shadow-accent/20 hover:bg-accent-strong transition-colors"
            >
              + Nuevo presupuesto
            </Link>
          )}
        </div>
      </div>

      <form className="max-w-md">
        <SearchField defaultValue={q} placeholder="Buscar por propiedad o parte..." />
      </form>

      <ResponsiveDataGrid
        isEmpty={budgets.length === 0}
        emptyMessage={q ? "No se encontraron presupuestos con esa búsqueda." : "Todavía no hay presupuestos cargados."}
        breakpoint="xl"
        mobileCards={
          <>
            {budgets.map((b) => {
              const isVenta = b.type === "VENTA";
              const compradorTotals = isVenta ? formatBudgetTotals(budgetTotalsByCurrency(itemsByRecipient(b.items, "COMPRADOR"))) : null;
              const propietarioTotals = isVenta ? formatBudgetTotals(budgetTotalsByCurrency(itemsByRecipient(b.items, "PROPIETARIO"))) : null;
              const alquilerTotals = !isVenta ? formatBudgetTotals(budgetTotalsByCurrency(b.items)) || "—" : null;
              const partes = isVenta
                ? `Comprador: ${b.buyerName ?? "—"} · Propietario: ${b.ownerName ?? "—"}`
                : `Inquilino: ${b.tenantName ?? "—"}`;

              return (
                <div
                  key={b.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/presupuestos/${b.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {b.unitDetail}
                      </Link>
                      <span className="shrink-0 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        {typeLabels[b.type]}
                      </span>
                    </div>
                    <p className="text-xs text-muted line-clamp-1">{partes}</p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="min-w-0">
                      <span className="block text-[10px] text-muted">{fmtDate.format(b.createdAt)}</span>
                      {isVenta ? (
                        <div className="text-xs font-semibold text-foreground tabular-nums">
                          <span className="block truncate">Comp.: {compradorTotals || "—"}</span>
                          <span className="block truncate text-muted">Prop.: {propietarioTotals || "—"}</span>
                        </div>
                      ) : (
                        <span className="text-sm font-bold text-foreground tabular-nums">{alquilerTotals}</span>
                      )}
                    </div>

                    <MobileDetailModal
                      title={b.unitDetail}
                      subtitle={`${typeLabels[b.type]} · ${fmtDate.format(b.createdAt)}`}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Fecha" value={fmtDate.format(b.createdAt)} />
                        <DetailRow label="Tipo" value={typeLabels[b.type]} />
                        {isVenta ? (
                          <>
                            <DetailRow label="Comprador" value={b.buyerName ?? "—"} />
                            <DetailRow label="Propietario" value={b.ownerName ?? "—"} />
                            <DetailRow label="Total comprador" value={compradorTotals || "—"} highlight />
                            <DetailRow label="Total propietario" value={propietarioTotals || "—"} highlight />
                          </>
                        ) : (
                          <>
                            <DetailRow label="Inquilino" value={b.tenantName ?? "—"} />
                            <DetailRow label="Total" value={alquilerTotals} highlight />
                          </>
                        )}
                        <DetailRow label="Hecho por" value={creatorLabel(b.createdBy)} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/backoffice/presupuestos/${b.id}`}
                          className="flex-1 inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                        >
                          Abrir presupuesto
                        </Link>
                        {canManage && (
                          <ConfirmDeleteButton
                            mensajeExito="Presupuesto eliminado"
                            action={eliminarPresupuesto.bind(null, b.id)}
                            triggerClassName="rounded-xl border border-border px-3.5 py-2.5 text-xs font-semibold text-muted hover:bg-background hover:text-destructive cursor-pointer"
                            title="¿Eliminar este presupuesto?"
                            description={`Se va a borrar "${b.unitDetail}" y todos sus conceptos cargados. Esta acción no se puede deshacer.`}
                          />
                        )}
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
                <th>Propiedad</th>
                <th>Partes</th>
                <th className="text-right">Total</th>
                <th>Hecho por</th>
                {canManage && <th className="text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {budgets.map((b) => {
                const isVenta = b.type === "VENTA";
                const compradorTotals = isVenta ? formatBudgetTotals(budgetTotalsByCurrency(itemsByRecipient(b.items, "COMPRADOR"))) : null;
                const propietarioTotals = isVenta ? formatBudgetTotals(budgetTotalsByCurrency(itemsByRecipient(b.items, "PROPIETARIO"))) : null;
                return (
                  <tr key={b.id}>
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(b.createdAt)}</td>
                    <td className="text-muted">{typeLabels[b.type]}</td>
                    <td>
                      <Link href={`/backoffice/presupuestos/${b.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                        {b.unitDetail}
                      </Link>
                    </td>
                    <td className="text-muted">
                      {isVenta
                        ? `Comprador: ${b.buyerName ?? "—"} · Propietario: ${b.ownerName ?? "—"}`
                        : `Inquilino: ${b.tenantName ?? "—"}`}
                    </td>
                    <td className="text-right text-foreground font-medium whitespace-nowrap">
                      {isVenta ? (
                        <span className="flex flex-col items-end text-xs">
                          <span>Comp.: {compradorTotals || "—"}</span>
                          <span className="text-muted">Prop.: {propietarioTotals || "—"}</span>
                        </span>
                      ) : (
                        formatBudgetTotals(budgetTotalsByCurrency(b.items)) || "—"
                      )}
                    </td>
                    <td className="text-muted">{creatorLabel(b.createdBy)}</td>
                    {canManage && (
                      <td className="text-right">
                        <ConfirmDeleteButton
                          mensajeExito="Presupuesto eliminado"
                          action={eliminarPresupuesto.bind(null, b.id)}
                          triggerClassName="rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-destructive cursor-pointer"
                          title="¿Eliminar este presupuesto?"
                          description={`Se va a borrar "${b.unitDetail}" y todos sus conceptos cargados. Esta acción no se puede deshacer.`}
                        />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} params={{ q }} />
    </div>
  );
}
