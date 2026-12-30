import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { conDesde, destinoVolver } from "@/lib/navegacion";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { notFound } from "next/navigation";
import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getRentalCommissionById, getAgents, agentLabel, getPagosAgentesDeComision } from "@/lib/caja";
import { clientLabel } from "@/lib/alquileres";
import { AlquilerCronogramaFields } from "@/components/backoffice/AlquilerCronogramaFields";
import { AgentSelect } from "@/components/backoffice/AgentSelect";
import { EditarMontoComision } from "@/components/backoffice/EditarMontoComision";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { confirmarCobroComisionAlquiler, registrarCronogramaAlquiler, marcarCuotaPagada, actualizarAgentesComisionAlquiler, actualizarMontoComisionAlquiler } from "../../actions";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const partyLabels: Record<string, string> = {
  COMPRADOR: "Comprador",
  VENDEDOR: "Vendedor",
  INQUILINO: "Inquilino",
  PROPIETARIO: "Propietario",
};

const methodLabels: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
};

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ desde?: string | string[] }>;
}

export default async function ComisionAlquilerDetailPage({ params, searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const canConfirmar = profile.permissions.includes("caja.comisiones.confirmar");
  const { id } = await params;
  const { desde } = await searchParams;
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) notFound();

  const canReasignar = profile.permissions.includes("caja.ver_todos");
  // La comisión y la lista de agentes no dependen una de otra: se piden
  // juntas en vez de esperar a tener la comisión para recién pedir los
  // agentes (un viaje a la base menos en fila).
  const [commission, agents, pagosAgentes] = await Promise.all([
    getRentalCommissionById(numericId, cajaOwnerId(profile)),
    canReasignar ? getAgents() : Promise.resolve([]),
    canReasignar ? getPagosAgentesDeComision(numericId) : Promise.resolve([]),
  ]);
  if (!commission) notFound();

  const isRenewal = commission.origin === "RENOVACION";
  // Con un cobro ya registrado en Caja el monto no se corrige desde acá
  // (ver actualizarMontoComisionAlquiler).
  const tieneCobro = !!commission.cashMovement || commission.installments.some((i) => i.status === "PAGADA");
  const totalCobrado = commission.installments
    .filter((i) => i.status === "PAGADA")
    .reduce((sum, i) => sum + Number(i.amount), 0);

  return (
    <div className="max-w-6xl w-full mx-auto">
      <SeccionTabs ruta={`/backoffice/caja/comisiones/${commission.id}`} desde={desde} />
      <RutaNavegacion
        migas={[
          { label: "Caja", href: "/backoffice/caja" },
          { label: "Comisión de alquileres", href: "/backoffice/caja/comisiones" },
          { label: `Comisión N° ${commission.id}` },
        ]}
        volver={destinoVolver(desde, { href: "/backoffice/caja/comisiones", label: "Comisión de alquileres" })}
      />

      <h1 className="mb-1 text-xl font-semibold text-foreground">
        {commission.contract.unit.address} — {clientLabel(commission.contract.tenant)}
      </h1>
      <p className="mb-6 text-sm text-muted">
        <Link href={conDesde(`/backoffice/administraciones/${commission.contractId}`, `/backoffice/caja/comisiones/${commission.id}`)} className="hover:underline">
          Ver contrato
        </Link>
      </p>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 rounded-xl border border-border p-5 text-sm">
        <div>
          <dt className="text-muted">Origen</dt>
          <dd className="text-foreground">{isRenewal ? "Renovación" : "Colocación"}</dd>
        </div>
        <div>
          <dt className="text-muted">Comisión acordada</dt>
          <dd className="font-medium text-foreground">
            {commission.currency} {fmtMoney(Number(commission.amount))}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Cobrado hasta ahora</dt>
          <dd className="font-medium text-foreground">
            {commission.currency} {fmtMoney(commission.cashMovement ? Number(commission.amount) : totalCobrado)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Fecha</dt>
          <dd className="text-foreground">{fmtDate.format(commission.earnedAt)}</dd>
        </div>
        {!isRenewal && (
          <>
            <div>
              <dt className="text-muted">Agente vendedor</dt>
              <dd className="text-foreground">{agentLabel(commission.vendedorAgent)}</dd>
            </div>
            <div>
              <dt className="text-muted">Agente captador</dt>
              <dd className="text-foreground">{agentLabel(commission.captadorAgent)}</dd>
            </div>
          </>
        )}
        {commission.notes && (
          <div className="col-span-2">
            <dt className="text-muted">Notas</dt>
            <dd className="whitespace-pre-line text-foreground">{commission.notes}</dd>
          </div>
        )}
      </dl>

      <h2 className="mb-3 mt-6 text-sm font-medium text-foreground">Cobro de la comisión</h2>

      {commission.cashMovement ? (
        <p className="rounded-xl border border-border p-5 text-sm text-muted">
          ✓ Cobrada
          {commission.cashMovement.method && ` — ${methodLabels[commission.cashMovement.method]}`}
        </p>
      ) : commission.installments.length > 0 ? (
        <ResponsiveDataGrid
          breakpoint="xl"
          mobileCards={
            <>
              {commission.installments.map((installment) => {
                const isPaid = installment.status === "PAGADA";
                const estadoText = isPaid
                  ? `Cobrada${installment.paidAt ? ` (${fmtDate.format(installment.paidAt)})` : ""}${installment.method ? ` — ${methodLabels[installment.method]}` : ""}`
                  : "Pendiente";

                return (
                  <div
                    key={installment.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold text-foreground">
                          Cuota {installment.numeroCuota}/{installment.totalCuotas}
                        </span>
                        <span className="block text-xs text-muted">Vence: {fmtDate.format(installment.dueDate)}</span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isPaid
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {isPaid ? "Cobrada" : "Pendiente"}
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                      <span className="text-base font-bold text-foreground tabular-nums">
                        {commission.currency} {fmtMoney(Number(installment.amount))}
                      </span>

                      <MobileDetailModal
                        title={`Cuota ${installment.numeroCuota}/${installment.totalCuotas}`}
                        subtitle={`Vence ${fmtDate.format(installment.dueDate)}`}
                        triggerLabel={canConfirmar && !isPaid ? "Detalle / Cobrar" : "Detalle"}
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Monto" value={`${commission.currency} ${fmtMoney(Number(installment.amount))}`} highlight />
                          <DetailRow label="Atribuida a" value={installment.attributedTo ? partyLabels[installment.attributedTo] : "—"} />
                          <DetailRow label="Pagaré" value={installment.pagareFirmado ? "Firmado" : "Sin pagaré"} />
                          <DetailRow label="Estado" value={estadoText} />
                        </div>
                        {canConfirmar && !isPaid && (
                          <ActionForm
                            mensajeExito="Cuota marcada como pagada"
                            action={marcarCuotaPagada.bind(null, installment.id)}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-border/50 bg-background/30 p-3.5"
                          >
                            <select name="method" defaultValue="" className="field py-2 text-xs" required>
                              <option value="" disabled>Medio…</option>
                              <option value="EFECTIVO">Efectivo</option>
                              <option value="TRANSFERENCIA">Transferencia</option>
                            </select>
                            <button
                              type="submit"
                              className="shrink-0 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer"
                            >
                              Marcar cobrada
                            </button>
                          </ActionForm>
                        )}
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
                  <th>Cuota</th>
                  <th>Vence</th>
                  <th className="text-right">Monto</th>
                  <th>Atribuida a</th>
                  <th>Pagaré</th>
                  <th>Estado</th>
                  {canConfirmar && <th />}
                </tr>
              </thead>
              <tbody>
                {commission.installments.map((installment) => (
                  <tr key={installment.id}>
                    <td className="text-muted font-medium">
                      {installment.numeroCuota}/{installment.totalCuotas}
                    </td>
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(installment.dueDate)}</td>
                    <td className="text-right font-semibold text-foreground whitespace-nowrap">{fmtMoney(Number(installment.amount))}</td>
                    <td className="text-muted">
                      {installment.attributedTo ? partyLabels[installment.attributedTo] : "—"}
                    </td>
                    <td className="text-muted">{installment.pagareFirmado ? "Firmado" : "Sin pagaré"}</td>
                    <td className="text-muted">
                      {installment.status === "PAGADA" ? (
                        <>
                          Cobrada{installment.paidAt ? ` (${fmtDate.format(installment.paidAt)})` : ""}
                          {installment.method ? ` — ${methodLabels[installment.method]}` : ""}
                        </>
                      ) : (
                        "Pendiente"
                      )}
                    </td>
                    {canConfirmar && (
                      <td>
                        {installment.status !== "PAGADA" && (
                          <ActionForm mensajeExito="Cuota marcada como pagada" action={marcarCuotaPagada.bind(null, installment.id)} className="flex items-center gap-1.5">
                            <select name="method" defaultValue="" className="field w-auto py-1 text-xs" required>
                              <option value="" disabled>Medio…</option>
                              <option value="EFECTIVO">Efectivo</option>
                              <option value="TRANSFERENCIA">Transferencia</option>
                            </select>
                            <button type="submit" className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface cursor-pointer">
                              Marcar cobrada
                            </button>
                          </ActionForm>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />
      ) : !canConfirmar ? (
        <p className="rounded-xl border border-border p-5 text-sm text-muted">Pendiente de cobro.</p>
      ) : isRenewal ? (
        // Renovación todavía no tiene esquema de cuotas propio (ver
        // CommissionInstallmentSource) — el monto entero se confirma de una.
        <ActionForm mensajeExito="Cobro confirmado" action={confirmarCobroComisionAlquiler.bind(null, commission.id)} className="flex items-center gap-2 rounded-xl border border-border p-5">
          <select name="method" defaultValue="" required className="field text-sm">
            <option value="" disabled>Medio…</option>
            <option value="EFECTIVO">Efectivo</option>
            <option value="TRANSFERENCIA">Transferencia</option>
          </select>
          <button type="submit" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-strong">
            Confirmar cobro
          </button>
        </ActionForm>
      ) : (
        <ActionForm mensajeExito="Cobro de la comisión registrado" action={registrarCronogramaAlquiler.bind(null, commission.id)} className="rounded-xl border border-border p-5">
          <AlquilerCronogramaFields totalAmount={Number(commission.amount)} currency={commission.currency} />
        </ActionForm>
      )}

      {!isRenewal && (
        <>
          <h2 className="mb-3 mt-6 text-sm font-medium text-foreground">Reparto de la comisión</h2>
          {commission.commissionScheme ? (
            <dl className="grid grid-cols-2 gap-x-8 gap-y-3 rounded-xl border border-border p-5 text-sm">
              <div>
                <dt className="text-muted">Fondo de reserva</dt>
                <dd className="text-foreground">{fmtMoney(Number(commission.reservaAmount))}</dd>
              </div>
              <div>
                <dt className="text-muted">
                  Agente fijo ({commission.commissionScheme.agenteFijo.firstName}{" "}
                  {commission.commissionScheme.agenteFijo.lastName})
                </dt>
                <dd className="text-foreground">{fmtMoney(Number(commission.agenteFijoAmount))}</dd>
              </div>
              <div>
                <dt className="text-muted">Vendedor</dt>
                <dd className="text-foreground">{fmtMoney(Number(commission.vendedorAmount))}</dd>
              </div>
              <div>
                <dt className="text-muted">Captador</dt>
                <dd className="text-foreground">{fmtMoney(Number(commission.captadorAmount))}</dd>
              </div>
              <div className="col-span-2 border-t border-border pt-3">
                <dt className="text-muted">Inmobiliaria</dt>
                <dd className="font-medium text-foreground">{fmtMoney(Number(commission.agenciaAmount))}</dd>
              </div>
            </dl>
          ) : (
            <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted">
              Todavía no hay un esquema de comisiones de Alquiler configurado — esta comisión se guardó sin repartir.
            </p>
          )}
        </>
      )}

      {canReasignar && (
        <details className="mt-6 rounded-xl border border-dashed border-border p-4">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-muted">
            Corregir monto de la comisión
          </summary>
          {tieneCobro ? (
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Esta comisión ya tiene un cobro registrado en Caja, así que el monto no se puede cambiar desde acá.
            </p>
          ) : (
            <>
              <p className="mt-2 mb-3 text-[11px] leading-relaxed text-muted">
                El reparto se recalcula con el mismo esquema con el que se cargó la comisión y con los agentes asignados
                hoy. Lo que se le debe a cada agente se actualiza solo.
              </p>
              <EditarMontoComision
                action={actualizarMontoComisionAlquiler.bind(null, commission.id)}
                currency={commission.currency}
                montoActual={Number(commission.amount)}
                esquema={
                  !isRenewal && commission.commissionScheme
                    ? {
                        reservaPercent: Number(commission.commissionScheme.reservaPercent),
                        agenteFijoPercent: Number(commission.commissionScheme.agenteFijoPercent),
                        vendedorPercent: Number(commission.commissionScheme.vendedorPercent),
                        captadorPercent: Number(commission.commissionScheme.captadorPercent),
                      }
                    : null
                }
                vendedorPresente={!!commission.vendedorAgentId}
                captadorPresente={!!commission.captadorAgentId}
                pagos={pagosAgentes}
                cuotasPendientes={commission.installments.filter((i) => i.status !== "PAGADA").length}
              />
            </>
          )}
        </details>
      )}

      {/* Define quién ve esta comisión — ver actualizarAgentesComisionAlquiler. */}
      {canReasignar && (
        <details className="mt-6 rounded-xl border border-dashed border-border p-4">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-muted">
            Corregir atribución de agentes
          </summary>
          <p className="mt-2 mb-3 text-[11px] leading-relaxed text-muted">
            Define quién ve esta comisión: además de vos, la ven el vendedor y el captador asignados. El reparto se recalcula: un rol sin agente queda para la inmobiliaria.
          </p>
          <ActionForm
            mensajeExito="Agentes actualizados"
            action={actualizarAgentesComisionAlquiler.bind(null, commission.id)}
            className="flex flex-wrap items-end gap-3"
          >
            <AgentSelect
              agents={agents}
              name="vendedorAgentId"
              label="Vendedor"
              defaultValue={commission.vendedorAgentId ?? ""}
              required={false}
            />
            <AgentSelect
              agents={agents}
              name="captadorAgentId"
              label="Captador"
              defaultValue={commission.captadorAgentId ?? ""}
              required={false}
            />
            <button
              type="submit"
              className="rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-surface cursor-pointer"
            >
              Guardar atribución
            </button>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
