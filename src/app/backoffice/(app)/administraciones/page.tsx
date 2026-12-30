import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getContracts, getContractGroups, clientLabel } from "@/lib/alquileres";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { SelectAllCheckbox } from "@/components/backoffice/SelectAllCheckbox";
import { SearchField } from "@/components/backoffice/SearchField";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import { asignarContratosAGrupo, finalizarContrato } from "./actions";
import { FinalizarContratoDialog } from "@/components/backoffice/FinalizarContratoDialog";
import { conDesde, rutaConParams } from "@/lib/navegacion";

const statusLabels: Record<string, string> = {
  ACTIVO: "Activo",
  FINALIZADO: "Finalizado",
  RESCINDIDO: "Rescindido",
  ANULADO: "Anulado",
};

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });

const BULK_FORM_ID = "asignar-grupo-form";

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function AdministracionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.ver");
  const scope = await getContractGroupScope(profile);
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const canManageGroups = profile.permissions.includes("administraciones.grupos.gestionar");
  const canFinalizar = profile.permissions.includes("administraciones.crear");

  const [{ items: contracts, total, totalPages, totalActivos, conIndexacionPendiente }, groups] = await Promise.all([
    getContracts(scope, q, page),
    canManageGroups ? getContractGroups() : Promise.resolve([]),
  ]);

  const hrefContrato = (id: number) =>
    conDesde(
      `/backoffice/administraciones/${id}`,
      q || page > 1
        ? rutaConParams("/backoffice/administraciones", { q, page: page > 1 ? String(page) : undefined })
        : null
    );

  const renderStatusBadge = (status: string) => (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
        status === "ACTIVO"
          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
          : "bg-muted/10 text-muted border-border/50"
      }`}
    >
      {statusLabels[status] ?? status}
    </span>
  );

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/administraciones" />

      {/* Header & Botón Crear */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Gestión de Contratos</h1>
          <p className="text-xs text-muted mt-1">Administración de contratos vigentes, grupos e indexaciones de alquiler</p>
        </div>
        {profile.permissions.includes("administraciones.crear") && (
          <Link
            href="/backoffice/administraciones/nuevo"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground transition-all hover:bg-accent-strong hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm shadow-accent/10 shrink-0"
          >
            Nuevo contrato
          </Link>
        )}
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          title="Total Contratos"
          value={total}
          subtitle={q ? "Resultados de búsqueda" : "Registrados en el sistema"}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Contratos Activos"
          value={totalActivos}
          subtitle="En vigencia actual"
          badge={{ label: "Activos", variant: "success" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Próx. Actualizaciones"
          value={conIndexacionPendiente}
          subtitle="Con fecha programada"
          badge={{ label: "Indexables", variant: "accent" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
      </div>

      {/* Buscador */}
      <form className="max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por N° de contrato, código, dirección, inquilino o propietario..." />
      </form>

      {/* Formulario de Asignación en Lote */}
      {canManageGroups && contracts.length > 0 && (
        <ActionForm
          mensajeExito="Contratos asignados a la cartera"
          action={asignarContratosAGrupo}
          id={BULK_FORM_ID}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-surface/40 p-3.5 text-xs text-muted shadow-xs"
        >
          <div className="flex items-center gap-2 font-medium text-foreground">
            <SelectAllCheckbox formId={BULK_FORM_ID} />
            <span>Seleccionar página</span>
          </div>

          {groups.length === 0 ? (
            <span>
              — todavía no hay grupos.{" "}
              <Link href="/backoffice/usuarios/grupos" className="text-accent font-semibold hover:underline">
                Crear uno
              </Link>
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select name="groupId" defaultValue="" className="field w-full sm:w-auto py-1.5 text-xs">
                <option value="">— Sin grupo —</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="h-8 px-4 rounded-xl border border-border bg-surface text-xs font-semibold text-foreground hover:bg-background cursor-pointer shadow-xs"
              >
                Asignar a grupo
              </button>
            </div>
          )}
        </ActionForm>
      )}

      {/* Grid Adaptativo (Tarjetas Compactas Móvil/Tablet + Tabla Desktop xl) */}
      <ResponsiveDataGrid
        isEmpty={contracts.length === 0}
        emptyMessage={q ? "No se encontraron contratos con esa búsqueda." : "Todavía no hay contratos cargados."}
        breakpoint="xl"
        mobileCards={
          <>
            {contracts.map((c) => {
              const rentFormatted = `${c.currency} ${fmtMoney(Number(c.rentAmount))}`;
              const nextActText = c.nextIndexationDueAt ? fmtDate.format(c.nextIndexationDueAt) : "—";

              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-start gap-2.5">
                    {canManageGroups && (
                      <input
                        type="checkbox"
                        form={BULK_FORM_ID}
                        name="contractIds"
                        value={c.id}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-accent rounded cursor-pointer"
                        aria-label={`Seleccionar contrato ${c.unit.propertyCode}`}
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={hrefContrato(c.id)}
                          className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                        >
                          {c.unit.address}
                        </Link>
                        {renderStatusBadge(c.status)}
                      </div>
                      <p className="text-[11px] text-muted truncate">
                        <span className="font-mono font-semibold text-accent">{c.unit.propertyCode}</span> · N° {c.id}
                        {c.group ? ` · ${c.group.name}` : ""}
                      </p>
                      <p className="text-xs text-muted truncate">
                        Inq.: <span className="font-medium text-foreground/85">{clientLabel(c.tenant)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="tabular-nums">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Alquiler{c.nextIndexationDueAt ? ` · Act. ${nextActText}` : ""}
                      </span>
                      <span className="text-base font-bold text-foreground">{rentFormatted}</span>
                    </div>

                    <MobileDetailModal
                      title={c.unit.address}
                      subtitle={`${c.unit.propertyCode} · Contrato N° ${c.id}`}
                      badge={renderStatusBadge(c.status)}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Inquilino" value={clientLabel(c.tenant)} />
                        <DetailRow label="Propietario" value={clientLabel(c.owner)} />
                        <DetailRow label="Alquiler" value={rentFormatted} highlight />
                        <DetailRow label="Administra" value={c.isAdministered ? "Sí" : "No"} />
                        <DetailRow label="Próx. actualización" value={nextActText} />
                        {canManageGroups && <DetailRow label="Grupo" value={c.group?.name ?? "—"} />}
                      </div>

                      {canFinalizar && c.status === "ACTIVO" && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/30 p-3.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                            Cerrar el contrato
                          </span>
                          <FinalizarContratoDialog
                            action={finalizarContrato.bind(null, c.id)}
                            contrato={`N° ${c.id} · ${c.unit.propertyCode} — ${c.unit.address}`}
                          />
                        </div>
                      )}

                      <Link
                        href={hrefContrato(c.id)}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir ficha de contrato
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
                {canManageGroups && <th className="w-8" />}
                <th>Código</th>
                <th>Unidad</th>
                <th>Partes</th>
                <th className="text-right">Alquiler</th>
                <th>Próx. actualización</th>
                {canManageGroups && <th>Grupo</th>}
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.id}>
                  {canManageGroups && (
                    <td>
                      <input
                        type="checkbox"
                        form={BULK_FORM_ID}
                        name="contractIds"
                        value={c.id}
                        className="h-4 w-4 accent-accent cursor-pointer rounded"
                        aria-label={`Seleccionar contrato ${c.unit.propertyCode}`}
                      />
                    </td>
                  )}
                  <td className="font-mono font-medium text-accent whitespace-nowrap">
                    {c.unit.propertyCode}
                    <span className="block font-sans text-[10px] font-normal text-muted">N° {c.id}</span>
                  </td>
                  <td>
                    <Link href={hrefContrato(c.id)} className="font-semibold text-foreground hover:text-accent hover:underline">
                      {c.unit.address}
                    </Link>
                  </td>
                  <td>
                    <span className="block text-xs text-foreground">
                      <span className="text-muted">Inq.:</span> {clientLabel(c.tenant)}
                    </span>
                    <span className="block text-xs text-muted">
                      Prop.: {clientLabel(c.owner)}
                    </span>
                  </td>
                  <td className="text-right font-semibold text-foreground whitespace-nowrap">
                    {c.currency} {fmtMoney(Number(c.rentAmount))}
                  </td>
                  <td className="text-muted whitespace-nowrap">
                    {c.nextIndexationDueAt ? fmtDate.format(c.nextIndexationDueAt) : "—"}
                  </td>
                  {canManageGroups && (
                    <td className="text-muted text-xs">{c.group?.name ?? "—"}</td>
                  )}
                  <td>
                    {canFinalizar && c.status === "ACTIVO" ? (
                      <span className="inline-flex items-center gap-2">
                        {statusLabels[c.status]}
                        <FinalizarContratoDialog
                          action={finalizarContrato.bind(null, c.id)}
                          contrato={`N° ${c.id} · ${c.unit.propertyCode} — ${c.unit.address}`}
                        />
                      </span>
                    ) : (
                      renderStatusBadge(c.status)
                    )}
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
