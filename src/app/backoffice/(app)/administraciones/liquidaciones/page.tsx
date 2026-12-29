import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getPaymentsForPeriod, getConcepts, paymentBreakdown, ownerSettlement, clientLabel, deudasAnterioresDe } from "@/lib/alquileres";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { describirDeudas, nombrePeriodo } from "@/lib/imputacion";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { CustomMonthPicker } from "@/components/backoffice/CustomMonthPicker";
import { SearchField } from "@/components/backoffice/SearchField";
import { CargarConceptosDialog } from "@/components/backoffice/CargarConceptosDialog";
import { CobrarDialog } from "@/components/backoffice/CobrarDialog";
import { PagarPropietarioDialog } from "@/components/backoffice/PagarPropietarioDialog";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { marcarLiquidacionEnviada, reabrirLiquidacion } from "../actions";
import { confirmarCobroComision } from "../../caja/actions";
import { conDesde } from "@/lib/navegacion";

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

const paymentStatusStyles: Record<string, string> = {
  PENDIENTE: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  ENVIADA: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20",
  PARCIAL: "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/20",
  PAGADO: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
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
  // Qué contratos arrastran deuda de meses anteriores: no se les puede
  // enviar este mes, y lo que paguen se imputa primero a esa deuda (ver
  // lib/imputacion.ts).
  const deudas = await withRetry(() =>
    deudasAnterioresDe(prisma, [...new Set(payments.map((p) => p.contractId))], { periodYear: year, periodMonth: month })
  );
  const sharedConceptListId = "liquidaciones-conceptos-catalogo";

  // La búsqueda se conserva al moverse de mes.
  function periodHref(m: number, y: number, conBusqueda = true) {
    const base = `/backoffice/administraciones/liquidaciones?mes=${m}&anio=${y}`;
    return conBusqueda && q ? `${base}&q=${encodeURIComponent(q)}` : base;
  }

  // Esta pantalla, con el mes y la búsqueda: las fichas que se abren
  // desde acá vuelven a este mismo lugar (ver lib/navegacion.ts).
  const estaPantalla = periodHref(month, year);
  const hrefContrato = (p: (typeof payments)[number]) =>
    conDesde(`/backoffice/administraciones/${p.contractId}`, estaPantalla);
  const hrefLiquidacion = (p: (typeof payments)[number]) =>
    conDesde(`/backoffice/administraciones/${p.contractId}/liquidaciones/${p.id}`, estaPantalla);

  const prev = month === 1 ? { m: 12, y: year - 1 } : { m: month - 1, y: year };
  const next = month === 12 ? { m: 1, y: year + 1 } : { m: month + 1, y: year };

  const renderStatusBadge = (status: string) => (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        paymentStatusStyles[status] ?? "bg-surface text-muted border-border"
      }`}
    >
      {paymentStatusLabels[status] ?? status}
    </span>
  );

  const renderAcciones = (
    p: (typeof payments)[number],
    total: number,
    managementFee: number,
    saldo: number,
    settlement: ReturnType<typeof ownerSettlement>
  ) => {
    const deuda = deudas.get(p.contractId) ?? [];
    return (
    <div className="flex flex-wrap items-center gap-1.5">
      {deuda.length > 0 && p.status !== "PAGADO" && (
        <span
          title={`Lo que pague se imputa primero a: ${describirDeudas(deuda)}`}
          className="inline-flex items-center rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-400"
        >
          Debe {deuda.map(nombrePeriodo).join(", ")}
        </span>
      )}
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
            conceptListId={sharedConceptListId}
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
          {deuda.length === 0 && (
            <ActionForm mensajeExito="Liquidación marcada como enviada" action={marcarLiquidacionEnviada.bind(null, p.id)}>
              <button
                type="submit"
                className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface cursor-pointer"
              >
                Marcar enviada
              </button>
            </ActionForm>
          )}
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
            className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-surface hover:text-foreground cursor-pointer"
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
          deudaAnterior={deuda.map((d) => ({ periodo: nombrePeriodo(d), saldo: d.saldo }))}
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
                className="flex flex-wrap items-center gap-1.5"
              >
                <select name="method" defaultValue="TRANSFERENCIA" required className="field w-auto py-1 text-xs">
                  <option value="TRANSFERENCIA">Transferencia</option>
                  <option value="EFECTIVO">Efectivo</option>
                </select>
                <button
                  type="submit"
                  title={`Confirmar que cobramos la comisión de ${p.currency} ${fmtMoney(managementFee)}`}
                  className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface cursor-pointer"
                >
                  Cobré comisión
                </button>
              </ActionForm>
            ))}
        </>
      )}
    </div>
    );
  };

  return (
    <div className="space-y-6">
      {canEdit && conceptSuggestions.length > 0 && (
        <datalist id={sharedConceptListId}>
          {conceptSuggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
      <div>
        <SeccionTabs ruta="/backoffice/administraciones/liquidaciones" />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Liquidaciones</h1>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-3.5 sm:p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
          <Link
            href={periodHref(prev.m, prev.y)}
            className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
          >
            ← Anterior
          </Link>

          <CustomMonthPicker
            month={month}
            year={year}
            basePath="/backoffice/administraciones/liquidaciones"
            q={q}
          />

          <Link
            href={periodHref(next.m, next.y)}
            className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface transition-colors cursor-pointer"
          >
            Siguiente →
          </Link>
        </div>

        <form className="w-full sm:max-w-sm lg:max-w-md">
          <input type="hidden" name="mes" value={month} />
          <input type="hidden" name="anio" value={year} />
          <SearchField
            defaultValue={q}
            clearHref={periodHref(month, year, false)}
            placeholder="Buscar por contrato, código, dirección, inquilino..."
          />
        </form>
      </div>

      <ResponsiveDataGrid
        isEmpty={payments.length === 0}
        emptyMessage={
          q ? `Ninguna liquidación de este período coincide con "${q}".` : "No hay liquidaciones para este período."
        }
        breakpoint="xl"
        mobileCards={
          <>
            {payments.map((p) => {
              const { total, managementFee, netForOwner } = paymentBreakdown(
                p.items,
                p.contract.managementFeePercent
              );
              const saldo = total - Number(p.paidAmount ?? 0);
              const settlement = ownerSettlement(p.partialPayments, managementFee, netForOwner);

              return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={hrefContrato(p)}
                          title="Abrir el contrato"
                          className="block text-sm font-bold text-foreground hover:text-accent leading-snug"
                        >
                          {p.contract.unit.address}
                        </Link>
                        <p className="text-[11px] text-muted">
                          {p.contract.unit.propertyCode} · Contrato N° {p.contractId}
                        </p>
                      </div>
                      {renderStatusBadge(p.status)}
                    </div>

                    <p className="text-xs text-muted truncate">
                      Inq.: <span className="font-medium text-foreground/85">{clientLabel(p.contract.tenant)}</span>
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Total liquidación
                      </span>
                      <Link
                        href={hrefLiquidacion(p)}
                        title="Abrir la liquidación"
                        className="block text-base font-bold text-accent hover:underline tabular-nums"
                      >
                        {p.currency} {fmtMoney(total)}
                      </Link>
                      {p.status === "PARCIAL" && (
                        <span className="block text-[11px] font-semibold text-orange-600 dark:text-orange-400 tabular-nums">
                          Saldo: {p.currency} {fmtMoney(saldo)}
                        </span>
                      )}
                    </div>

                    <MobileDetailModal
                      title={p.contract.unit.address}
                      subtitle={`${p.contract.unit.propertyCode} · N° ${p.contractId} · ${monthNames[p.periodMonth - 1]} ${p.periodYear}`}
                      badge={renderStatusBadge(p.status)}
                      triggerLabel={canEdit ? "Detalle y acciones" : "Ver detalle"}
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Inquilino" value={clientLabel(p.contract.tenant)} />
                        <DetailRow label="Propietario" value={clientLabel(p.contract.owner)} />
                        <DetailRow label="Total" value={`${p.currency} ${fmtMoney(total)}`} highlight />
                        <DetailRow label="Comisión" value={`${p.currency} ${fmtMoney(managementFee)}`} />
                        <DetailRow label="Neto propietario" value={`${p.currency} ${fmtMoney(netForOwner)}`} />
                        <DetailRow
                          label="Saldo pendiente"
                          value={p.status === "PARCIAL" ? `${p.currency} ${fmtMoney(saldo)}` : "—"}
                        />
                      </div>

                      {canEdit && (
                        <div className="space-y-2 rounded-xl border border-border/50 bg-background/30 p-3.5">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">
                            Acciones disponibles
                          </span>
                          {renderAcciones(p, total, managementFee, saldo, settlement)}
                        </div>
                      )}

                      <Link
                        href={hrefLiquidacion(p)}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir ficha completa de liquidación
                      </Link>
                      <Link
                        href={hrefContrato(p)}
                        className="flex w-full items-center justify-center rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-surface transition-colors"
                      >
                        Ver contrato N° {p.contractId}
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
                <th>Propietario</th>
                <th className="text-right">Total</th>
                <th className="text-right">Comisión</th>
                <th className="text-right">Neto propietario</th>
                <th>Estado</th>
                <th className="text-right">Saldo</th>
                {canEdit && <th>Acciones</th>}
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
                  <tr key={p.id}>
                    <td className="text-muted">
                      <span className="font-medium">{p.contract.unit.propertyCode}</span>
                      <span className="block text-[10px] text-muted/70">N° {p.contractId}</span>
                    </td>
                    <td>
                      <Link
                        href={hrefContrato(p)}
                        title="Abrir el contrato"
                        className="font-semibold text-foreground hover:text-accent hover:underline"
                      >
                        {p.contract.unit.address}
                      </Link>
                      <span className="block text-[11px] text-muted">Inq.: {clientLabel(p.contract.tenant)}</span>
                    </td>
                    <td className="text-muted">{clientLabel(p.contract.owner)}</td>
                    <td className="text-right whitespace-nowrap">
                      <Link
                        href={hrefLiquidacion(p)}
                        title="Abrir la liquidación"
                        className="font-semibold text-accent hover:underline"
                      >
                        {p.currency} {fmtMoney(total)}
                      </Link>
                    </td>
                    <td className="text-right text-muted whitespace-nowrap">
                      {p.currency} {fmtMoney(managementFee)}
                    </td>
                    <td className="text-right text-foreground font-medium whitespace-nowrap">
                      {p.currency} {fmtMoney(netForOwner)}
                    </td>
                    <td>{renderStatusBadge(p.status)}</td>
                    <td className="text-right text-muted whitespace-nowrap">
                      {p.status === "PARCIAL" ? `${p.currency} ${fmtMoney(saldo)}` : "—"}
                    </td>
                    {canEdit && <td>{renderAcciones(p, total, managementFee, saldo, settlement)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        }
      />
    </div>
  );
}
