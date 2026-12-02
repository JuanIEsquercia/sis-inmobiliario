import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getContractsDueForIndexation, getContractsNearingEnd, getIndexTypes, clientLabel } from "@/lib/alquileres";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { AdministracionesTabs } from "@/components/backoffice/AdministracionesTabs";
import { IndexacionPercentField } from "@/components/backoffice/IndexacionPercentField";
import { RentCalculatorEmbed } from "@/components/RentCalculatorEmbed";
import { SearchField } from "@/components/backoffice/SearchField";
import { actualizarRenovacionEsperada, aplicarIndexacion, aplicarActualizacionAutomatica, actualizarIndicesAhora } from "../actions";
import { getEstadoIndices, getPropuestas } from "@/lib/actualizaciones";
import { claveFecha, mesesIPCIncluidos } from "@/lib/indices";
import { AplicarActualizacionDialog, type DetalleActualizacion } from "@/components/backoffice/AplicarActualizacionDialog";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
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
      <button type="submit" className="rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground hover:bg-accent-strong">
        Aplicar
      </button>
    </ActionForm>
  );

  return (
    <div>
      <AdministracionesTabs active="actualizaciones" />
      <h1 id="actualizaciones-atrasadas" className="mb-2 text-xl font-semibold text-foreground scroll-mt-6">Actualizaciones</h1>
      <p className="mb-4 text-sm text-muted">
        Contratos que actualizan el alquiler en los próximos 30 días — las ya vencidas y sin aplicar quedan arriba,
        marcadas como atrasadas, hasta que se apliquen. Los contratos por ICL o IPC traen el aumento calculado con los
        índices oficiales; se aplica con el botón, después de revisarlo.
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border bg-surface/30 px-4 py-3 text-xs">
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
          <ActionForm mensajeExito="Índices actualizados" action={actualizarIndicesAhora} className="ml-auto">
            <button type="submit" className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold hover:bg-surface cursor-pointer">
              Actualizar índices ahora
            </button>
          </ActionForm>
        )}
      </div>

      <form className="mb-6 max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por N° de contrato, código, dirección, inquilino o propietario..." />
      </form>

      {contracts.length === 0 ? (
        <p className="text-sm text-muted">
          {q ? `Ninguna actualización pendiente coincide con "${q}".` : "No hay actualizaciones pendientes en los próximos 30 días."}
        </p>
      ) : (
        <div className="mb-10 overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Unidad</th>
                <th className="px-4 py-3">Inquilino</th>
                <th className="px-4 py-3">Alquiler actual</th>
                <th className="px-4 py-3">Índice</th>
                <th className="px-4 py-3">Actualiza el</th>
                {canIndexar && <th className="px-4 py-3">Aplicar actualización</th>}
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const days = daysUntil(c.nextIndexationDueAt!);
                const isOverdue = days < 0;
                return (
                  <tr key={c.id} className="border-b border-border last:border-0 hover:bg-surface">
                    <td className="px-4 py-3 text-muted">
                      {c.unit.propertyCode}
                      <span className="block text-[10px] text-muted/70">N° {c.id}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/backoffice/administraciones/${c.id}`} className="font-medium text-foreground hover:underline">
                        {c.unit.address}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-muted">{clientLabel(c.tenant)}</td>
                    <td className="px-4 py-3 text-foreground">
                      {c.currency} {c.rentAmount.toString()}
                    </td>
                    <td className="px-4 py-3 text-muted">{c.indexType?.code ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className="text-muted">{fmtDateUTC.format(c.nextIndexationDueAt!)}</span>
                      {isOverdue ? (
                        <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                          Atrasada {Math.abs(days)}d
                        </span>
                      ) : (
                        <span className="ml-2 text-[10px] text-muted/70">({days === 0 ? "hoy" : `en ${days}d`})</span>
                      )}
                    </td>
                    {canIndexar && (
                      <td className="px-4 py-3">
                        {(() => {
                          const pc = propuestas.get(c.id);
                          if (!pc) return formManual(c);
                          const p = pc.propuesta;
                          const manual = (
                            <details className="mt-1.5">
                              <summary className="cursor-pointer text-[10px] text-muted hover:text-foreground">Cargar % a mano</summary>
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
                                <span className="text-foreground">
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
                        })()}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 id="contratos-por-vencer" className="mb-2 text-lg font-semibold text-foreground scroll-mt-6">Contratos por vencer</h2>
      <p className="mb-4 text-sm text-muted">
        Vencimiento en los próximos 60 días — momento natural para decidir si la renovación va a cobrar comisión.
      </p>

      {nearingEnd.length === 0 ? (
        <p className="text-sm text-muted">
          {q ? `Ningún contrato por vencer coincide con "${q}".` : "No hay contratos por vencer en los próximos 60 días."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Unidad</th>
                <th className="px-4 py-3">Inquilino</th>
                <th className="px-4 py-3">Vence el</th>
                <th className="px-4 py-3">Faltan</th>
                <th className="px-4 py-3">¿Cobra comisión al renovar?</th>
              </tr>
            </thead>
            <tbody>
              {nearingEnd.map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0 hover:bg-surface">
                  <td className="px-4 py-3 text-muted">
                    {c.unit.propertyCode}
                    <span className="block text-[10px] text-muted/70">N° {c.id}</span>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/backoffice/administraciones/${c.id}`} className="font-medium text-foreground hover:underline">
                      {c.unit.address}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted">{clientLabel(c.tenant)}</td>
                  <td className="px-4 py-3 text-muted">{fmtDate.format(c.endDate)}</td>
                  <td className="px-4 py-3 text-foreground">{daysUntil(c.endDate)} días</td>
                  <td className="px-4 py-3">
                    {canEdit ? (
                      <ActionForm mensajeExito="Renovación actualizada" action={actualizarRenovacionEsperada.bind(null, c.id)} className="flex items-center gap-1.5">
                        <select
                          name="renewalCommissionExpected"
                          defaultValue={
                            c.renewalCommissionExpected === true ? "true" : c.renewalCommissionExpected === false ? "false" : ""
                          }
                          className="field py-1 text-xs"
                        >
                          <option value="">A confirmar</option>
                          <option value="true">Sí</option>
                          <option value="false">No</option>
                        </select>
                        <button type="submit" className="rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface">
                          Guardar
                        </button>
                      </ActionForm>
                    ) : (
                      <span className="text-muted">
                        {c.renewalCommissionExpected === true ? "Sí" : c.renewalCommissionExpected === false ? "No" : "A confirmar"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Calculadora de arquiler.com, embebida acá para tenerla a mano
          sin salir del sistema (no calcula nada del sistema en sí, es
          un servicio externo). Tema y color de fondo siguen el modo
          claro/oscuro del panel — ver RentCalculatorEmbed. El
          overflow-x-auto es un resguardo puntual: si el contenido de
          adentro del iframe no llega a achicarse del todo en pantallas
          angostas, que scrollee esta tarjeta nada más, no la página
          entera (el fix real es min-w-0 en <main>, ver BackofficeShell). */}
      <div className="mt-10 rounded-xl border border-border bg-surface/30 p-5 shadow-xs">
        <h2 className="mb-1 text-sm font-bold uppercase tracking-wider text-muted">Calculadora de actualización</h2>
        <p className="mb-4 text-xs text-muted">Vía arquiler.com.</p>
        <div className="overflow-x-auto">
          <RentCalculatorEmbed />
        </div>
      </div>
    </div>
  );
}
