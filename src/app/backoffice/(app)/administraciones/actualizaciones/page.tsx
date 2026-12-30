import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getContractsDueForIndexation, getContractsNearingEnd, getIndexTypes, clientLabel } from "@/lib/alquileres";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { IndexacionPercentField } from "@/components/backoffice/IndexacionPercentField";
import { RentCalculatorEmbed } from "@/components/RentCalculatorEmbed";
import { SearchField } from "@/components/backoffice/SearchField";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { actualizarRenovacionEsperada, aplicarIndexacion, aplicarActualizacionAutomatica, actualizarIndicesAhora } from "../actions";
import { getEstadoIndices, getPropuestas } from "@/lib/actualizaciones";
import { claveFecha, mesesIPCIncluidos } from "@/lib/indices";
import { AplicarActualizacionDialog, type DetalleActualizacion } from "@/components/backoffice/AplicarActualizacionDialog";
import { conDesde, rutaConParams } from "@/lib/navegacion";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
// Fechas de índice: guardadas a medianoche UTC, se formatean en UTC para
// que el 1/9 no se muestre como 31/8 en hora argentina.
const fmtDateUTC = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" });
const fmtMesUTC = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });

// Diferencia en días de calendario (no horas exactas) — puede dar
// negativo (ya venció y sigue sin aplicarse), a propósito: es la señal
// de "atrasada" que antes esta lista perdía silenciosamente.
function daysUntil(date: Date): number {
  const now = new Date();
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const target = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((target - startOfToday) / (1000 * 60 * 60 * 24));
}

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function ActualizacionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.ver");
  const canEdit = profile.permissions.includes("administraciones.crear");
  const canIndexar = profile.permissions.includes("administraciones.indexacion");
  const scope = await getContractGroupScope(profile);
  const q = (await searchParams).q?.trim() || undefined;
  // El contrato que abras vuelve a esta pantalla, a la misma sección
  // (atrasadas o por vencer) y con la misma búsqueda.
  const hrefContrato = (id: number, seccion: "actualizaciones-atrasadas" | "contratos-por-vencer") =>
    conDesde(
      `/backoffice/administraciones/${id}`,
      `${rutaConParams("/backoffice/administraciones/actualizaciones", { q })}#${seccion}`
    );
  const [contracts, nearingEnd, indexTypes, estadoIndices] = await Promise.all([
    getContractsDueForIndexation(scope, 30, q),
    getContractsNearingEnd(scope, 60, q),
    getIndexTypes(),
    getEstadoIndices(),
  ]);
  const propuestas = await getPropuestas(contracts);

  // Formulario de carga manual por % — único camino para índices sin
  // fuente automática (CAC, sin índice) y respaldo para ICL/IPC.
  const formManual = (c: (typeof contracts)[number]) => (
    <ActionForm
      mensajeExito="Actualización aplicada"
      action={aplicarIndexacion.bind(null, c.id)}
      className="flex flex-wrap items-center gap-1.5"
    >
      <IndexacionPercentField
        currentAmount={Number(c.rentAmount)}
        currency={c.currency}
        compact
        ariaLabel={`% de actualización para ${c.unit.propertyCode}`}
      />
      <select
        name="indexTypeId"
        defaultValue={c.indexTypeId ?? ""}
        className="field w-24 py-1 text-xs"
        aria-label={`Índice para ${c.unit.propertyCode}`}
      >
        <option value="">Sin índice</option>
        {indexTypes.map((i) => (
          <option key={i.id} value={i.id}>
            {i.code}
          </option>
        ))}
      </select>
      <button type="submit" className="rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer">
        Aplicar
      </button>
    </ActionForm>
  );

  const renderAplicarActualizacion = (c: (typeof contracts)[number]) => {
    const pc = propuestas.get(c.id);
    if (!pc) return formManual(c);
    const p = pc.propuesta;
    const manual = (
      <details className="mt-1.5">
        <summary className="cursor-pointer text-[11px] text-muted hover:text-foreground">Cargar % a mano</summary>
        <div className="mt-1.5">{formManual(c)}</div>
      </details>
    );
    if (p.estado === "faltaIndice") {
      return (
        <div className="text-xs">
          <span className="text-muted">
            Esperando{" "}
            {p.faltan
              .map((f) => (p.codigo === "IPC" ? `IPC de ${fmtMesUTC.format(f)}` : `ICL del ${fmtDateUTC.format(f)}`))
              .join(" y ")}
            {p.codigo === "IPC" && " (el INDEC lo publica a mediados del mes siguiente)"}
          </span>
          {manual}
        </div>
      );
    }
    const detalle: DetalleActualizacion = {
      codigo: p.codigo,
      propertyCode: c.unit.propertyCode,
      currency: c.currency,
      montoActual: c.rentAmount.toString(),
      montoNuevo: p.montoNuevo,
      porcentaje: p.porcentaje,
      coeficiente: p.coeficiente,
      inicioPeriodo: p.inicioPeriodo.toISOString(),
      fechaAjuste: p.fechaAjuste.toISOString(),
      base: { fecha: p.base.fecha.toISOString(), valor: p.base.valor },
      final: { fecha: p.final.fecha.toISOString(), valor: p.final.valor },
      mesesIPC: p.codigo === "IPC" ? mesesIPCIncluidos(p.base.fecha, p.final.fecha).map((m) => m.toISOString()) : [],
      cobradasSinActualizar: pc.cobradasSinActualizar.map(
        (x) => `${String(x.periodMonth).padStart(2, "0")}/${x.periodYear} (${x.status.toLowerCase()})`
      ),
    };
    return (
      <div className="text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-foreground tabular-nums">
            <strong>+{p.porcentaje}%</strong> → {c.currency} {Number(p.montoNuevo).toLocaleString("es-AR")}
          </span>
          <AplicarActualizacionDialog
            action={aplicarActualizacionAutomatica.bind(null, c.id, claveFecha(p.fechaAjuste))}
            detalle={detalle}
          />
        </div>
        {pc.cobradasSinActualizar.length > 0 && (
          <span className="mt-1 block text-[10px] text-accent">
            {pc.cobradasSinActualizar.length} liquidación(es) ya cobradas con el monto anterior
          </span>
        )}
        {manual}
      </div>
    );
  };

  const renderRenovacionControl = (c: (typeof nearingEnd)[number]) =>
    canEdit ? (
      <ActionForm
        mensajeExito="Renovación actualizada"
        action={actualizarRenovacionEsperada.bind(null, c.id)}
        className="flex items-center gap-1.5"
      >
        <select
          name="renewalCommissionExpected"
          defaultValue={
            c.renewalCommissionExpected === true ? "true" : c.renewalCommissionExpected === false ? "false" : ""
          }
          className="field py-1.5 text-xs"
        >
          <option value="">A confirmar</option>
          <option value="true">Sí</option>
          <option value="false">No</option>
        </select>
        <button type="submit" className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface cursor-pointer">
          Guardar
        </button>
      </ActionForm>
    ) : (
      <span className="text-muted">
        {c.renewalCommissionExpected === true ? "Sí" : c.renewalCommissionExpected === false ? "No" : "A confirmar"}
      </span>
    );

  return (
    <div className="space-y-8">
      <div>
        <SeccionTabs ruta="/backoffice/administraciones/actualizaciones" />
        <h1 id="actualizaciones-atrasadas" className="text-xl sm:text-2xl font-bold tracking-tight text-foreground scroll-mt-6">
          Actualizaciones
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">
          Contratos que actualizan el alquiler en los próximos 30 días — las ya vencidas y sin aplicar quedan arriba,
          marcadas como atrasadas, hasta que se apliquen. Los contratos por ICL o IPC traen el aumento calculado con los
          índices oficiales; se aplica con el botón, después de revisarlo.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 rounded-2xl border border-border/60 bg-surface px-4 py-3.5 text-xs shadow-xs">
        {["ICL", "IPC"].map((codigo) => {
          const e = estadoIndices.find((x) => x.codigo === codigo);
          return (
            <span key={codigo} className="text-muted">
              <strong className="text-foreground">{codigo}</strong>{" "}
              {e?.ultimaFecha
                ? codigo === "ICL"
                  ? `cargado hasta el ${fmtDateUTC.format(e.ultimaFecha)}`
                  : `último publicado: ${fmtMesUTC.format(e.ultimaFecha)}`
                : "sin valores cargados"}
            </span>
          );
        })}
        {canIndexar && (
          <ActionForm mensajeExito="Índices actualizados" action={actualizarIndicesAhora} className="sm:ml-auto">
            <button type="submit" className="rounded-xl border border-border bg-background/70 px-3 py-1.5 text-xs font-semibold hover:bg-surface cursor-pointer transition-colors">
              Actualizar índices ahora
            </button>
          </ActionForm>
        )}
      </div>

      <form className="max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por N° de contrato, código, dirección, inquilino o propietario..." />
      </form>

      <ResponsiveDataGrid
        isEmpty={contracts.length === 0}
        emptyMessage={
          q ? `Ninguna actualización pendiente coincide con "${q}".` : "No hay actualizaciones pendientes en los próximos 30 días."
        }
        breakpoint="xl"
        mobileCards={
          <>
            {contracts.map((c) => {
              const days = daysUntil(c.nextIndexationDueAt!);
              const isOverdue = days < 0;
              const badge = isOverdue ? (
                <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                  Atrasada {Math.abs(days)}d
                </span>
              ) : (
                <span className="shrink-0 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[10px] font-semibold text-muted">
                  {days === 0 ? "Hoy" : `En ${days}d`}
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
                        href={hrefContrato(c.id, "actualizaciones-atrasadas")}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {c.unit.address}
                      </Link>
                      {badge}
                    </div>
                    <p className="text-xs text-muted truncate">
                      {c.unit.propertyCode} · N° {c.id} · {clientLabel(c.tenant)}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        {c.indexType?.code ?? "Sin índice"} · {fmtDateUTC.format(c.nextIndexationDueAt!)}
                      </span>
                      <span className="text-base font-bold text-foreground tabular-nums">
                        {c.currency} {fmtMoney(Number(c.rentAmount))}
                      </span>
                    </div>

                    <MobileDetailModal
                      title={c.unit.address}
                      subtitle={`${c.unit.propertyCode} · Contrato N° ${c.id}`}
                      badge={badge}
                      triggerLabel={canIndexar ? "Actualizar" : "Detalle"}
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Inquilino" value={clientLabel(c.tenant)} />
                        <DetailRow label="Alquiler actual" value={`${c.currency} ${fmtMoney(Number(c.rentAmount))}`} highlight />
                        <DetailRow label="Índice" value={c.indexType?.code ?? "—"} />
                        <DetailRow label="Fecha de ajuste" value={fmtDateUTC.format(c.nextIndexationDueAt!)} />
                      </div>

                      {canIndexar && (
                        <div className="space-y-2 rounded-xl border border-border/50 bg-background/30 p-3.5">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">
                            Aplicar actualización
                          </span>
                          {renderAplicarActualizacion(c)}
                        </div>
                      )}

                      <Link
                        href={hrefContrato(c.id, "actualizaciones-atrasadas")}
                        className="flex w-full items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-foreground hover:bg-background transition-colors"
                      >
                        Abrir contrato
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
                <th className="text-right">Alquiler actual</th>
                <th>Índice</th>
                <th>Actualiza el</th>
                {canIndexar && <th>Aplicar actualización</th>}
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const days = daysUntil(c.nextIndexationDueAt!);
                const isOverdue = days < 0;
                return (
                  <tr key={c.id}>
                    <td className="text-muted">
                      <span className="font-medium">{c.unit.propertyCode}</span>
                      <span className="block text-[10px] text-muted/70">N° {c.id}</span>
                    </td>
                    <td>
                      <Link href={hrefContrato(c.id, "actualizaciones-atrasadas")} className="font-semibold text-foreground hover:text-accent hover:underline">
                        {c.unit.address}
                      </Link>
                    </td>
                    <td className="text-muted">{clientLabel(c.tenant)}</td>
                    <td className="text-right font-semibold text-foreground whitespace-nowrap">
                      {c.currency} {fmtMoney(Number(c.rentAmount))}
                    </td>
                    <td className="text-muted">{c.indexType?.code ?? "—"}</td>
                    <td className="whitespace-nowrap">
                      <span className="text-muted">{fmtDateUTC.format(c.nextIndexationDueAt!)}</span>
                      {isOverdue ? (
                        <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                          Atrasada {Math.abs(days)}d
                        </span>
                      ) : (
                        <span className="ml-2 text-[10px] text-muted/70">({days === 0 ? "hoy" : `en ${days}d`})</span>
                      )}
                    </td>
                    {canIndexar && <td>{renderAplicarActualizacion(c)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
      />

      <section className="space-y-4">
        <div>
          <h2 id="contratos-por-vencer" className="text-lg font-bold tracking-tight text-foreground scroll-mt-6">
            Contratos por vencer
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Vencimiento en los próximos 60 días — momento natural para decidir si la renovación va a cobrar comisión.
          </p>
        </div>

        <ResponsiveDataGrid
          isEmpty={nearingEnd.length === 0}
          emptyMessage={
            q ? `Ningún contrato por vencer coincide con "${q}".` : "No hay contratos por vencer en los próximos 60 días."
          }
          breakpoint="lg"
          mobileCards={
            <>
              {nearingEnd.map((c) => {
                const daysLeft = daysUntil(c.endDate);
                return (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={hrefContrato(c.id, "contratos-por-vencer")}
                          className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                        >
                          {c.unit.address}
                        </Link>
                        <span className="shrink-0 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[11px] font-semibold text-foreground tabular-nums">
                          {daysLeft}d
                        </span>
                      </div>
                      <p className="text-xs text-muted truncate">
                        {c.unit.propertyCode} · N° {c.id} · {clientLabel(c.tenant)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                      <span className="text-xs text-muted">
                        Vence: <strong className="text-foreground">{fmtDate.format(c.endDate)}</strong>
                      </span>
                      <MobileDetailModal
                        title={c.unit.address}
                        subtitle={`${c.unit.propertyCode} · Contrato N° ${c.id}`}
                        triggerLabel={canEdit ? "Gestionar" : "Detalle"}
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Inquilino" value={clientLabel(c.tenant)} />
                          <DetailRow label="Vence el" value={fmtDate.format(c.endDate)} highlight />
                          <DetailRow label="Faltan" value={`${daysLeft} días`} />
                        </div>
                        <div className="space-y-2 rounded-xl border border-border/50 bg-background/30 p-3.5">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">
                            ¿Cobra comisión al renovar?
                          </span>
                          {renderRenovacionControl(c)}
                        </div>
                        <Link
                          href={hrefContrato(c.id, "contratos-por-vencer")}
                          className="flex w-full items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-foreground hover:bg-background transition-colors"
                        >
                          Abrir contrato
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
                  <th>Vence el</th>
                  <th>Faltan</th>
                  <th>¿Cobra comisión al renovar?</th>
                </tr>
              </thead>
              <tbody>
                {nearingEnd.map((c) => (
                  <tr key={c.id}>
                    <td className="text-muted">
                      <span className="font-medium">{c.unit.propertyCode}</span>
                      <span className="block text-[10px] text-muted/70">N° {c.id}</span>
                    </td>
                    <td>
                      <Link href={hrefContrato(c.id, "contratos-por-vencer")} className="font-semibold text-foreground hover:text-accent hover:underline">
                        {c.unit.address}
                      </Link>
                    </td>
                    <td className="text-muted">{clientLabel(c.tenant)}</td>
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(c.endDate)}</td>
                    <td className="font-semibold text-foreground whitespace-nowrap">{daysUntil(c.endDate)} días</td>
                    <td>{renderRenovacionControl(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />
      </section>

      {/* Calculadora de arquiler.com, embebida acá para tenerla a mano
          sin salir del sistema (no calcula nada del sistema en sí, es
          un servicio externo). */}
      <div className="rounded-2xl border border-border/60 bg-surface p-4 sm:p-5 shadow-xs">
        <h2 className="mb-1 text-sm font-bold uppercase tracking-wider text-muted">Calculadora de actualización</h2>
        <p className="mb-4 text-xs text-muted">Vía arquiler.com.</p>
        <div className="overflow-x-auto">
          <RentCalculatorEmbed />
        </div>
      </div>
    </div>
  );
}
