import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import {
  getCreditCheckById,
  ultimoPeriodo,
  totalChequesRechazados,
  resumenChequesRechazados,
  consultantLabel,
  groupHistoricoByEntidad,
} from "@/lib/central-deudores";
import { SITUACION_LABELS, SITUACION_DETAIL, situacionColorClass, situacionRowClass, type DeudaResult, type ChequesResult } from "@/lib/bcra";
import { ConfirmDeleteButton } from "@/components/backoffice/ConfirmDeleteButton";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { consultarCreditCheck, eliminarCreditCheck } from "../../actions";

const fmtDateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" });
const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

function periodoLabel(periodo: string): string {
  // AAAAMM -> "MM/AAAA"
  if (!/^\d{6}$/.test(periodo)) return periodo;
  return `${periodo.slice(4)}/${periodo.slice(0, 4)}`;
}

interface PageProps {
  params: Promise<{ cuit: string; id: string }>;
}

export default async function CreditCheckDetailPage({ params }: PageProps) {
  const profile = await requirePermission("central_deudores.consultar");
  const canDelete = profile.permissions.includes("central_deudores.eliminar");
  const { cuit, id } = await params;
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) notFound();

  const check = await getCreditCheckById(numericId);
  // El cuit de la URL es solo para que el link sea legible/navegable
  // desde el historial — la fuente de verdad es el id; si no coincide,
  // es un link armado a mano o viejo, no una consulta real.
  if (!check || check.cuit !== cuit) notFound();

  // Guardados por nosotros mismos en consultarCreditCheck a partir de la
  // respuesta cruda del BCRA — el shape ya está validado en ese punto.
  const deuda = check.deudaData as unknown as DeudaResult | null;
  const historico = check.historicoData as unknown as DeudaResult | null;
  const cheques = check.chequesRechazadosData as unknown as ChequesResult | null;
  const periodoActual = ultimoPeriodo(deuda);
  const cantidadCheques = totalChequesRechazados(cheques);
  const resumenCheques = resumenChequesRechazados(cheques);
  const historicoPorBanco = groupHistoricoByEntidad(historico);

  return (
    <div>
      <RutaNavegacion
        migas={[
          { label: "Central de Deudores", href: "/backoffice/central-deudores" },
          { label: check.denominacion ?? cuit, href: `/backoffice/central-deudores/${cuit}` },
          { label: "Consulta" },
        ]}
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{check.denominacion ?? "Sin denominación AFIP"}</h1>
          <p className="font-mono text-sm text-muted">CUIT/CUIL {check.cuit}</p>
        </div>
        <div className="flex items-center gap-2">
          <ActionForm mensajeExito="Consulta realizada" action={consultarCreditCheck}>
            <input type="hidden" name="cuit" value={check.cuit} />
            <button type="submit" className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface hover:text-foreground">
              Volver a consultar
            </button>
          </ActionForm>
          <Link
            href={`/backoffice/central-deudores/${check.cuit}/${check.id}/imprimir`}
            className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-strong"
          >
            Exportar PDF
          </Link>
          {canDelete && (
            <ConfirmDeleteButton
              mensajeExito="Consulta eliminada"
              action={eliminarCreditCheck.bind(null, check.cuit, check.id)}
              triggerLabel="Eliminar"
              triggerClassName="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface hover:text-foreground cursor-pointer"
              title="¿Eliminar esta consulta?"
              description={`Se va a borrar esta consulta puntual del ${fmtDateTime.format(check.consultedAt)}. Las demás consultas de este CUIT quedan intactas.`}
            />
          )}
        </div>
      </div>

      <p className="mb-6 text-xs text-muted">
        Consultado el {fmtDateTime.format(check.consultedAt)} por {consultantLabel(check.consultedBy)}.
      </p>

      {!check.found ? (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5 text-sm text-emerald-700">
          Sin antecedentes en el BCRA — no figura deuda, historial de atrasos ni cheques rechazados para este
          CUIT/CUIL.
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Situación actual */}
          <section>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">
              Situación actual {periodoActual && `— período ${periodoLabel(periodoActual.periodo)}`}
            </h2>
            {!periodoActual || periodoActual.entidades.length === 0 ? (
              <p className="text-sm text-muted">Sin deuda informada en el sistema financiero.</p>
            ) : (
              <ResponsiveDataGrid
                breakpoint="lg"
                mobileCards={
                  <>
                    {periodoActual.entidades.map((e, i) => {
                      const flags = [
                        e.refinanciaciones && "Refinanciación",
                        e.recategorizacionOblig && "Recategorización obligatoria",
                        e.situacionJuridica && "Situación jurídica",
                        e.irrecDisposicionTecnica && "Irrecuperable por disp. técnica",
                        e.enRevision && "En revisión",
                        e.procesoJud && "Proceso judicial",
                      ].filter(Boolean);
                      const badge = (
                        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${situacionColorClass(e.situacion)}`}>
                          Sit. {e.situacion}
                        </span>
                      );
                      return (
                        <div
                          key={`${e.entidad}-${i}`}
                          className={`flex flex-col justify-between gap-2.5 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs ${situacionRowClass(e.situacion)}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-bold text-foreground leading-snug">{e.entidad}</span>
                            {badge}
                          </div>
                          <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-2.5">
                            <div className="tabular-nums">
                              <span className="block text-[10px] uppercase text-muted">Monto (miles $)</span>
                              <span className="text-base font-bold text-foreground">{fmtMoney(e.monto)}</span>
                            </div>
                            <MobileDetailModal
                              title={e.entidad}
                              subtitle={`Situación ${e.situacion} — ${SITUACION_LABELS[e.situacion] ?? "—"}`}
                              badge={badge}
                              triggerLabel="Detalle"
                            >
                              <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                                <DetailRow label="Situación" value={`${e.situacion} — ${SITUACION_LABELS[e.situacion] ?? "—"}`} />
                                <DetailRow label="Monto (miles $)" value={fmtMoney(e.monto)} highlight />
                                <DetailRow label="Días atraso" value={e.diasAtrasoPago ?? 0} />
                                <DetailRow label="Observaciones" value={flags.length ? flags.join(", ") : "—"} />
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
                        <th>Entidad</th>
                        <th>Situación</th>
                        <th>Monto (miles $)</th>
                        <th>Días atraso</th>
                        <th>Observaciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {periodoActual.entidades.map((e, i) => {
                        const flags = [
                          e.refinanciaciones && "Refinanciación",
                          e.recategorizacionOblig && "Recategorización obligatoria",
                          e.situacionJuridica && "Situación jurídica",
                          e.irrecDisposicionTecnica && "Irrecuperable por disp. técnica",
                          e.enRevision && "En revisión",
                          e.procesoJud && "Proceso judicial",
                        ].filter(Boolean);
                        return (
                          <tr key={`${e.entidad}-${i}`} className={situacionRowClass(e.situacion)}>
                            <td className="font-medium text-foreground">{e.entidad}</td>
                            <td>
                              <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(e.situacion)}`}>
                                {e.situacion} — {SITUACION_LABELS[e.situacion] ?? "—"}
                              </span>
                            </td>
                            <td className="text-muted whitespace-nowrap">{fmtMoney(e.monto)}</td>
                            <td className="text-muted">{e.diasAtrasoPago ?? 0}</td>
                            <td className="text-xs text-muted">{flags.length ? flags.join(", ") : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                }
              />
            )}
          </section>

          {/* Histórico 24 meses — agrupado por banco, no por período, así
              se sigue la evolución de cada entidad de un vistazo */}
          <section>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">Histórico (24 meses)</h2>
            {historicoPorBanco.length === 0 ? (
              <p className="text-sm text-muted">Sin historial informado.</p>
            ) : (
              <div className="flex flex-col gap-4">
                {historicoPorBanco.map((banco) => (
                  <div key={banco.entidad} className="overflow-x-auto rounded-xl border border-border">
                    <div className="flex items-center justify-between border-b border-border bg-surface/40 px-4 py-2.5">
                      <span className="text-sm font-semibold text-foreground">{banco.entidad}</span>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(banco.peorSituacion)}`}>
                        Peor situación: {banco.peorSituacion}
                      </span>
                    </div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                          <th className="px-4 py-2.5">Período</th>
                          <th className="px-4 py-2.5">Situación</th>
                          <th className="px-4 py-2.5">Monto (miles $)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {banco.periodos.map((p) => (
                          <tr key={p.periodo} className={`border-b border-border last:border-0 hover:bg-surface ${situacionRowClass(p.situacion)}`}>
                            <td className="px-4 py-2.5 text-muted">{periodoLabel(p.periodo)}</td>
                            <td className="px-4 py-2.5">
                              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${situacionColorClass(p.situacion)}`}>
                                {p.situacion}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-muted">{fmtMoney(p.monto)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Cheques rechazados */}
          <section>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">
              Cheques rechazados {cantidadCheques > 0 && `(${cantidadCheques})`}
            </h2>
            {!cheques || cantidadCheques === 0 ? (
              <p className="text-sm text-muted">Sin cheques rechazados informados.</p>
            ) : (
              <>
                {/* Resumen calculado acá — la API no lo trae armado, a
                    diferencia del reporte que publica la propia web del
                    BCRA (ver comentario en resumenChequesRechazados). */}
                <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface/30 p-4">
                    <p className="text-xs uppercase tracking-wide text-muted">Total rechazados</p>
                    <p className="text-lg font-bold text-foreground">{resumenCheques.totalCantidad}</p>
                    <p className="text-xs text-muted">$ {fmtMoney(resumenCheques.totalMonto)}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/30 p-4">
                    <p className="text-xs uppercase tracking-wide text-muted">Abonados (levantados)</p>
                    <p className="text-lg font-bold text-foreground">{resumenCheques.abonadosCantidad}</p>
                    <p className="text-xs text-muted">$ {fmtMoney(resumenCheques.abonadosMonto)}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface/30 p-4">
                    <p className="text-xs uppercase tracking-wide text-muted">% abonados</p>
                    <p className="text-lg font-bold text-foreground">
                      {resumenCheques.totalCantidad > 0
                        ? `${((resumenCheques.abonadosCantidad / resumenCheques.totalCantidad) * 100).toFixed(2)}%`
                        : "—"}{" "}
                      <span className="text-sm font-normal text-muted">cant.</span>
                    </p>
                    <p className="text-xs text-muted">
                      {resumenCheques.totalMonto > 0
                        ? `${((resumenCheques.abonadosMonto / resumenCheques.totalMonto) * 100).toFixed(2)}% en monto`
                        : "—"}
                    </p>
                  </div>
                </div>

                <ResponsiveDataGrid
                  breakpoint="lg"
                  mobileCards={
                    <>
                      {cheques.causales.flatMap((c) =>
                        c.entidades.flatMap((e) =>
                          e.detalle.map((d) => (
                            <div
                              key={d.nroCheque}
                              className="flex flex-col justify-between gap-2.5 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="block text-sm font-bold text-foreground">Cheque N° {d.nroCheque}</span>
                                  <span className="block text-xs text-muted">{c.causal}</span>
                                </div>
                                <span className="shrink-0 text-xs text-muted">{fmtDate.format(new Date(d.fechaRechazo))}</span>
                              </div>
                              <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-2.5">
                                <span className="text-base font-bold text-foreground tabular-nums">$ {fmtMoney(d.monto)}</span>
                                <MobileDetailModal
                                  title={`Cheque N° ${d.nroCheque}`}
                                  subtitle={c.causal}
                                  triggerLabel="Detalle"
                                >
                                  <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                                    <DetailRow label="Causal" value={c.causal} />
                                    <DetailRow label="Fecha rechazo" value={fmtDate.format(new Date(d.fechaRechazo))} />
                                    <DetailRow label="Monto" value={`$ ${fmtMoney(d.monto)}`} highlight />
                                    <DetailRow
                                      label="Fecha de pago"
                                      value={d.fechaPago ? fmtDate.format(new Date(d.fechaPago)) : "Sin abonar"}
                                    />
                                    <DetailRow
                                      label="Multa"
                                      value={d.fechaPagoMulta ? `Paga (${fmtDate.format(new Date(d.fechaPagoMulta))})` : d.estadoMulta ?? "—"}
                                    />
                                  </div>
                                </MobileDetailModal>
                              </div>
                            </div>
                          ))
                        )
                      )}
                    </>
                  }
                  table={
                    <table className="bo-table">
                      <thead>
                        <tr>
                          <th>Causal</th>
                          <th>N° Cheque</th>
                          <th>Fecha rechazo</th>
                          <th>Monto</th>
                          <th>Fecha de pago (cheque)</th>
                          <th>Multa</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cheques.causales.flatMap((c) =>
                          c.entidades.flatMap((e) =>
                            e.detalle.map((d) => (
                              <tr key={d.nroCheque}>
                                <td className="text-foreground">{c.causal}</td>
                                <td className="text-muted">{d.nroCheque}</td>
                                <td className="text-muted whitespace-nowrap">{fmtDate.format(new Date(d.fechaRechazo))}</td>
                                <td className="text-foreground font-medium whitespace-nowrap">$ {fmtMoney(d.monto)}</td>
                                <td className="text-muted whitespace-nowrap">
                                  {d.fechaPago ? fmtDate.format(new Date(d.fechaPago)) : "Sin abonar"}
                                </td>
                                <td className="text-muted">
                                  {d.fechaPagoMulta ? `Paga (${fmtDate.format(new Date(d.fechaPagoMulta))})` : d.estadoMulta ?? "—"}
                                </td>
                              </tr>
                            ))
                          )
                        )}
                      </tbody>
                    </table>
                  }
                />
              </>
            )}
          </section>
        </div>
      )}

      {/* Leyenda — texto oficial del BCRA (Texto ordenado de
          Clasificación de deudores), siempre visible aunque no haya
          antecedentes, para que quien lea el informe sepa qué
          significaría cada número si apareciera. */}
      <section className="mt-10">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">¿Qué significa cada situación?</h2>
        <ResponsiveDataGrid
          breakpoint="md"
          mobileCards={
            <>
              {[1, 2, 3, 4, 5].map((s) => (
                <div key={s} className="rounded-2xl border border-border/60 bg-surface p-4 shadow-xs space-y-2">
                  <div>
                    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${situacionColorClass(s)}`}>
                      Situación {s}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <p className="text-muted">
                      <strong className="text-foreground">Comercial:</strong> {SITUACION_DETAIL[s].comercial}
                    </p>
                    <p className="text-muted">
                      <strong className="text-foreground">Consumo / vivienda:</strong> {SITUACION_DETAIL[s].consumo}
                    </p>
                  </div>
                </div>
              ))}
            </>
          }
          table={
            <table className="bo-table">
              <thead>
                <tr>
                  <th>Situación</th>
                  <th>Cartera comercial</th>
                  <th>Cartera consumo o vivienda</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5].map((s) => (
                  <tr key={s}>
                    <td>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(s)}`}>{s}</span>
                    </td>
                    <td className="text-muted">{SITUACION_DETAIL[s].comercial}</td>
                    <td className="text-muted">{SITUACION_DETAIL[s].consumo}</td>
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
