import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getPaymentsForPeriod, getConcepts, paymentBreakdown, ownerSettlement, clientLabel } from "@/lib/alquileres";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { AdministracionesTabs } from "@/components/backoffice/AdministracionesTabs";
import { CustomMonthPicker } from "@/components/backoffice/CustomMonthPicker";
import { SearchField } from "@/components/backoffice/SearchField";
import { CargarConceptosDialog } from "@/components/backoffice/CargarConceptosDialog";
import { CobrarDialog } from "@/components/backoffice/CobrarDialog";
import { PagarPropietarioDialog } from "@/components/backoffice/PagarPropietarioDialog";
import { marcarLiquidacionEnviada, reabrirLiquidacion } from "../actions";
import { confirmarCobroComision } from "../../caja/actions";

const monthNames = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const paymentStatusLabels: Record<string, string> = {
  PENDIENTE: "Pendiente",
  ENVIADA: "Enviada",
  PARCIAL: "Parcial",
  PAGADO: "Pagado",
};

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

interface PageProps {
  searchParams: Promise<{ mes?: string; anio?: string; q?: string }>;
}

export default async function LiquidacionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.ver");
  const canEdit = profile.permissions.includes("administraciones.pagos");
  // Confirmar el cobro de la comisión es un permiso de Caja, no de
  // Administraciones — se ofrece acá para no hacerte cambiar de módulo,
  // pero sigue respetando su propio permiso.
  const canConfirmarComision = profile.permissions.includes("caja.administracion.confirmar");
  const scope = await getContractGroupScope(profile);
  const sp = await searchParams;

  const now = new Date();
  const month = Number(sp.mes) || now.getUTCMonth() + 1;
  const year = Number(sp.anio) || now.getUTCFullYear();
  const q = sp.q?.trim() || undefined;

  // El catálogo de conceptos se pide una sola vez para toda la página:
  // alimenta las sugerencias del modal de cada fila.
  const [payments, concepts] = await Promise.all([
    getPaymentsForPeriod(scope, month, year, q),
    canEdit ? getConcepts() : Promise.resolve([]),
  ]);
  const conceptSuggestions = concepts.filter((c) => !c.isSystem).map((c) => c.name);

  // La búsqueda se conserva al moverse de mes.
  function periodHref(m: number, y: number, conBusqueda = true) {
    const base = `/backoffice/administraciones/liquidaciones?mes=${m}&anio=${y}`;
    return conBusqueda && q ? `${base}&q=${encodeURIComponent(q)}` : base;
  }

  const prev = month === 1 ? { m: 12, y: year - 1 } : { m: month - 1, y: year };
  const next = month === 12 ? { m: 1, y: year + 1 } : { m: month + 1, y: year };

  return (
    <div>
      <AdministracionesTabs active="liquidaciones" />
      <h1 className="mb-6 text-xl font-semibold text-foreground">Liquidaciones</h1>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/60 bg-surface p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Link
            href={periodHref(prev.m, prev.y)}
            className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
          >
            ← Anterior
          </Link>

          {/* Antes era un cartel fijo: el único modo de cambiar de
              período era Anterior/Siguiente, de a un mes — ir a un
              período de hace un año eran 12 clics. Ahora abre el mismo
              panel que Caja y Agentes (mes en grilla, y el año también
              elegible directo). */}
          <CustomMonthPicker
            month={month}
            year={year}
            basePath="/backoffice/administraciones/liquidaciones"
            q={q}
          />

          <Link
            href={periodHref(next.m, next.y)}
            className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
          >
            Siguiente →
          </Link>
        </div>
      </div>

      <form className="mb-6 max-w-xl">
        <input type="hidden" name="mes" value={month} />
        <input type="hidden" name="anio" value={year} />
        <SearchField
          defaultValue={q}
          clearHref={periodHref(month, year, false)}
          placeholder="Buscar por N° de contrato, código, dirección, inquilino o propietario..."
        />
      </form>

      {payments.length === 0 ? (
        <p className="text-sm text-muted">
          {q ? `Ninguna liquidación de este período coincide con "${q}".` : "No hay liquidaciones para este período."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Unidad</th>
                <th className="px-4 py-3">Propietario</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Comisión</th>
                <th className="px-4 py-3">Neto propietario</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Saldo</th>
                {canEdit && <th className="px-4 py-3">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => {
                const { total, managementFee, netForOwner } = paymentBreakdown(
                  p.items,
                  p.contract.managementFeePercent
                );
                const saldo = total - Number(p.paidAmount ?? 0);
                const settlement = ownerSettlement(p.partialPayments, managementFee, netForOwner);
                return (
                  <tr key={p.id} className="border-b border-border last:border-0 hover:bg-surface">
                    <td className="px-4 py-3 text-muted">
                      {p.contract.unit.propertyCode}
                      <span className="block text-[10px] text-muted/70">N° {p.contractId}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/backoffice/administraciones/${p.contractId}/liquidaciones/${p.id}`}
                        className="font-medium text-foreground hover:underline"
                      >
                        {p.contract.unit.address}
                      </Link>
                      <span className="block text-[10px] text-muted">Inq.: {clientLabel(p.contract.tenant)}</span>
                    </td>
                    <td className="px-4 py-3 text-muted">{clientLabel(p.contract.owner)}</td>
                    <td className="px-4 py-3 text-foreground">
                      {p.currency} {fmtMoney(total)}
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {p.currency} {fmtMoney(managementFee)}
                    </td>
                    <td className="px-4 py-3 text-foreground">
                      {p.currency} {fmtMoney(netForOwner)}
                    </td>
                    <td className="px-4 py-3 text-muted">{paymentStatusLabels[p.status]}</td>
                    <td className="px-4 py-3 text-muted">
                      {p.status === "PARCIAL" ? `${p.currency} ${fmtMoney(saldo)}` : "—"}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                        {p.status === "PENDIENTE" && (
                          <>
                            {/* Cargar los montos del mes sin salir de
                                esta pantalla: era el único salto que le
                                quedaba al circuito. */}
                            <CargarConceptosDialog
                              paymentId={p.id}
                              propertyCode={p.contract.unit.propertyCode}
                              address={p.contract.unit.address}
                              periodLabel={`${monthNames[p.periodMonth - 1]} ${p.periodYear}`}
                              currency={p.currency}
                              managementFeePercent={Number(p.contract.managementFeePercent ?? 0)}
                              conceptSuggestions={conceptSuggestions}
                              items={p.items.map((i) => ({
                                id: i.id,
                                name: i.concept.name,
                                isSystem: i.concept.isSystem,
                                // Decimal no cruza la frontera a un
                                // client component.
                                amount: i.amount === null ? null : Number(i.amount),
                                notes: i.notes,
                              }))}
                            />
                            <ActionForm mensajeExito="Liquidación marcada como enviada" action={marcarLiquidacionEnviada.bind(null, p.id)}>
                              <button
                                type="submit"
                                className="rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface cursor-pointer"
                              >
                                Marcar enviada
                              </button>
                            </ActionForm>
                          </>
                        )}
                        {/* Reabrir vive acá y no solo en la ficha: si el
                            descuento se acuerda después de enviarla,
                            reabrir sigue siendo un acto deliberado pero
                            ya no cuesta salir de la pantalla. Solo desde
                            ENVIADA — con un cobro encima ya no aplica
                            (ver reabrirLiquidacion). */}
                        {p.status === "ENVIADA" && (
                          <ActionForm mensajeExito="Liquidación reabierta" action={reabrirLiquidacion.bind(null, p.id)}>
                            <button
                              type="submit"
                              title="Volver a Pendiente para corregir montos o agregar un concepto"
                              className="rounded-lg border border-border px-2 py-1 text-xs text-muted hover:bg-surface hover:text-foreground cursor-pointer"
                            >
                              Reabrir
                            </button>
                          </ActionForm>
                        )}
                        {(p.status === "ENVIADA" || p.status === "PARCIAL") && (
                          <CobrarDialog
                            paymentId={p.id}
                            propertyCode={p.contract.unit.propertyCode}
                            address={p.contract.unit.address}
                            tenantName={clientLabel(p.contract.tenant)}
                            periodLabel={`${monthNames[p.periodMonth - 1]} ${p.periodYear}`}
                            currency={p.currency}
                            total={total}
                            saldo={saldo}
                          />
                        )}
                        {/* Qué falta hacer depende de a quién le entró la
                            plata, y son consecuencias espejadas (ver
                            ownerSettlement). Antes se asumía siempre que
                            había pasado por la inmobiliaria, así que en
                            el caso habitual —el inquilino le transfiere
                            directo al propietario— pedía registrar un
                            giro que nunca existió, y el paso que sí
                            faltaba (cobrar nuestra comisión) quedaba
                            escondido en otro módulo. */}
                        {p.status === "PAGADO" && p.saldadaPreSistema && (
                          <span
                            className="text-xs text-muted"
                            title="Se cobró por fuera, antes de cargar el contrato en el sistema: no hay giro ni comisión pendientes"
                          >
                            ✓ Saldada antes del sistema
                          </span>
                        )}
                        {p.status === "PAGADO" && !p.saldadaPreSistema && (
                          <>
                            {p.ownerPaidAt ? (
                              <span className="text-xs text-muted">✓ Propietario pagado</span>
                            ) : settlement.requiereGiro ? (
                              <PagarPropietarioDialog
                                paymentId={p.id}
                                propertyCode={p.contract.unit.propertyCode}
                                address={p.contract.unit.address}
                                ownerName={clientLabel(p.contract.owner)}
                                periodLabel={`${monthNames[p.periodMonth - 1]} ${p.periodYear}`}
                                currency={p.currency}
                                netAmount={settlement.aGirar}
                              />
                            ) : (
                              <span
                                className="text-xs text-muted"
                                title="El inquilino le pagó directo al propietario: no hay neto que girarle"
                              >
                                ✓ Cobró el propietario
                              </span>
                            )}

                            {/* El paso que de verdad queda pendiente
                                cuando cobró el propietario: nuestra
                                comisión. Se confirma acá mismo en vez de
                                mandarte a Caja › Administración. */}
                            {canConfirmarComision &&
                              (p.cashMovement ? (
                                <span className="text-xs text-muted">✓ Comisión cobrada</span>
                              ) : managementFee <= 0 ? (
                                // Sin comisión no hay nada que confirmar:
                                // el contrato está al 0% (familiares,
                                // acuerdos particulares) o el período no
                                // tiene base, como un mes de gracia. Antes
                                // igual se mostraba el botón y al apretarlo
                                // no pasaba nada, así que la liquidación
                                // quedaba pendiente para siempre.
                                <span
                                  className="text-xs text-muted"
                                  title="Este contrato no cobra comisión de administración para este período"
                                >
                                  ✓ Sin comisión
                                </span>
                              ) : (
                                <ActionForm
                                  mensajeExito="Cobro confirmado"
                                  action={confirmarCobroComision.bind(null, p.id)}
                                  className="flex items-center gap-1.5"
                                >
                                  <select name="method" defaultValue="TRANSFERENCIA" required className="field py-1 text-xs">
                                    <option value="TRANSFERENCIA">Transferencia</option>
                                    <option value="EFECTIVO">Efectivo</option>
                                  </select>
                                  <button
                                    type="submit"
                                    title={`Confirmar que cobramos la comisión de ${p.currency} ${fmtMoney(managementFee)}`}
                                    className="rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface cursor-pointer"
                                  >
                                    Cobré comisión
                                  </button>
                                </ActionForm>
                              ))}
                          </>
                        )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
