import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { conDesde, destinoVolver } from "@/lib/navegacion";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { notFound } from "next/navigation";
import { requirePermission, cajaOwnerId } from "@/lib/auth";
import { getSaleById, getAgents, agentLabel } from "@/lib/caja";
import { ClientPicker } from "@/components/backoffice/ClientPicker";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { ConfirmDeleteButton } from "@/components/backoffice/ConfirmDeleteButton";
import { AgentSelect } from "@/components/backoffice/AgentSelect";
import { marcarCuotaPagada, actualizarPartesVenta, eliminarVenta, actualizarAgentesVenta } from "../../actions";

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

export default async function VentaDetailPage({ params, searchParams }: PageProps) {
  const profile = await requirePermission("caja.ver");
  const { id } = await params;
  const { desde } = await searchParams;
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) notFound();

  // Reasignar la atribución define quién ve esta venta, así que va con
  // caja.ver_todos y no con el permiso de cargar ventas.
  const canReasignar = profile.permissions.includes("caja.ver_todos");
  // La venta y la lista de agentes no dependen una de otra: se piden
  // juntas en vez de esperar a tener la venta para recién pedir los
  // agentes (un viaje a la base menos en fila).
  const [sale, agents] = await Promise.all([
    getSaleById(numericId, cajaOwnerId(profile)),
    canReasignar ? getAgents() : Promise.resolve([]),
  ]);
  if (!sale) notFound();

  const canCollect = profile.permissions.includes("caja.ventas.crear");
  const totalCobrado = sale.installments
    .filter((i) => i.status === "PAGADA")
    .reduce((sum, i) => sum + Number(i.amount), 0);

  return (
    <div className="max-w-6xl w-full mx-auto space-y-6">
      <SeccionTabs ruta={`/backoffice/caja/ventas/${sale.id}`} desde={desde} />
      <div>
        <RutaNavegacion
          migas={[
            { label: "Caja", href: "/backoffice/caja" },
            { label: "Ventas", href: "/backoffice/caja/ventas" },
            { label: `Venta ${sale.unit.propertyCode}` },
          ]}
          volver={destinoVolver(desde, { href: "/backoffice/caja/ventas", label: "Ventas" })}
        />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
          {sale.unit.propertyCode} — {sale.unit.address}
        </h1>
        <p className="text-xs text-muted mt-1">
          <Link href={conDesde(`/backoffice/historial/${sale.unitId}`, `/backoffice/caja/ventas/${sale.id}`)} className="hover:underline text-accent">
            Ver historial completo de la propiedad
          </Link>
        </p>
      </div>

      {canCollect ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-surface/40 p-4 sm:p-5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted mb-1">Partes de la Operación</h2>
          <p className="text-xs text-muted/90 mb-4">
            Podés confirmar o actualizar el comprador y la parte vendedora en cualquier momento.
          </p>
          <ActionForm mensajeExito="Partes actualizadas" action={actualizarPartesVenta.bind(null, sale.id)} className="flex flex-col gap-4 sm:flex-row">
            <div className="flex-1">
              <ClientPicker namePrefix="seller" roleLabel="Parte vendedora" initialSelected={sale.seller} />
            </div>
            <div className="flex-1">
              <ClientPicker namePrefix="buyer" roleLabel="Comprador" initialSelected={sale.buyer} />
            </div>
            <button
              type="submit"
              className="h-10 rounded-xl border border-border bg-surface px-5 text-xs font-semibold text-foreground hover:bg-background transition-colors sm:self-end cursor-pointer"
            >
              Guardar Partes
            </button>
          </ActionForm>
        </div>
      ) : (
        (sale.seller || sale.buyer) && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-border/60 bg-surface p-5 text-sm shadow-xs">
            {sale.seller && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Parte Vendedora</dt>
                <dd className="font-bold text-foreground mt-0.5">
                  {sale.seller.firstName} {sale.seller.lastName}
                </dd>
              </div>
            )}
            {sale.buyer && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted">Comprador</dt>
                <dd className="font-bold text-foreground mt-0.5">
                  {sale.buyer.firstName} {sale.buyer.lastName}
                </dd>
              </div>
            )}
          </dl>
        )
      )}

      {/* Ficha Resumen de la Venta */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-border/60 bg-surface p-5 text-xs sm:text-sm shadow-xs">
        {sale.initialPriceAmount && (
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Precio Inicio</dt>
            <dd className="font-bold text-foreground mt-0.5">
              {sale.currency} {fmtMoney(Number(sale.initialPriceAmount))}
            </dd>
          </div>
        )}
        {sale.saleAmount && (
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Precio Cierre</dt>
            <dd className="font-bold text-foreground mt-0.5">
              {sale.currency} {fmtMoney(Number(sale.saleAmount))}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Comisión Acordada</dt>
          <dd className="font-extrabold text-accent mt-0.5">
            {sale.currency} {fmtMoney(Number(sale.commissionAmount))}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Cobrado hasta ahora</dt>
          <dd className="font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
            {sale.currency} {fmtMoney(totalCobrado)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Fecha de Cierre</dt>
          <dd className="font-semibold text-foreground mt-0.5">{fmtDate.format(sale.closedAt)}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Agente Vendedor</dt>
          <dd className="font-semibold text-foreground mt-0.5">{agentLabel(sale.vendedorAgent)}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Agente Captador</dt>
          <dd className="font-semibold text-foreground mt-0.5">{agentLabel(sale.captadorAgent)}</dd>
        </div>
        {sale.notes && (
          <div className="col-span-2 sm:col-span-4 border-t border-border/40 pt-3 mt-1">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Notas</dt>
            <dd className="whitespace-pre-line text-foreground mt-0.5">{sale.notes}</dd>
          </div>
        )}
      </dl>

      {/* Corregir la atribución. Con el alcance por agente esto pasó a ser
          necesario: una venta sin agente asignado, o con el equivocado, es
          una venta que ese agente no ve — y antes la única salida era
          borrarla y recargarla. Solo para quien tiene caja.ver_todos: el
          que decide quién ve qué. */}
      {canReasignar && (
        <details className="mt-4 rounded-xl border border-dashed border-border p-4">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-muted">
            Corregir atribución de agentes
          </summary>
          <p className="mt-2 mb-3 text-[11px] leading-relaxed text-muted">
            Define quién ve esta venta: además de vos, la ven el vendedor y el captador asignados. El reparto se recalcula: un rol sin agente queda para la inmobiliaria.
          </p>
          <ActionForm mensajeExito="Agentes actualizados" action={actualizarAgentesVenta.bind(null, sale.id)} className="flex flex-wrap items-end gap-3">
            <AgentSelect
              agents={agents}
              name="vendedorAgentId"
              label="Vendedor"
              defaultValue={sale.vendedorAgentId ?? ""}
              required={false}
            />
            <AgentSelect
              agents={agents}
              name="captadorAgentId"
              label="Captador"
              defaultValue={sale.captadorAgentId ?? ""}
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

      {/* Cuotas de la Comisión */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Cobro de la Comisión (Cuotas)</h2>

        <ResponsiveDataGrid
          isEmpty={sale.installments.length === 0}
          emptyMessage="No hay cuotas programadas."
          breakpoint="xl"
          mobileCards={
            <>
              {sale.installments.map((installment) => {
                const isPaid = installment.status === "PAGADA";
                const estadoText = isPaid
                  ? `Cobrada${installment.paidAt ? ` (${fmtDate.format(installment.paidAt)})` : ""}${installment.method ? ` — ${methodLabels[installment.method]}` : ""}`
                  : "Pendiente";
                const badge = (
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      isPaid
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                    }`}
                  >
                    {isPaid ? "✓ Cobrada" : "Pendiente"}
                  </span>
                );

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
                      {badge}
                    </div>

                    <div className="flex items-end justify-between gap-2 border-t border-border/40 pt-3">
                      <span className="text-base font-bold text-foreground tabular-nums">
                        {sale.currency} {fmtMoney(Number(installment.amount))}
                      </span>

                      <MobileDetailModal
                        title={`Cuota ${installment.numeroCuota}/${installment.totalCuotas}`}
                        subtitle={`Vence ${fmtDate.format(installment.dueDate)}`}
                        badge={badge}
                        triggerLabel={canCollect && !isPaid ? "Detalle / Cobrar" : "Detalle"}
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Monto" value={`${sale.currency} ${fmtMoney(Number(installment.amount))}`} highlight />
                          <DetailRow label="Atribuida a" value={installment.attributedTo ? partyLabels[installment.attributedTo] : "—"} />
                          <DetailRow label="Pagaré" value={installment.pagareFirmado ? "Firmado" : "Sin pagaré"} />
                          <DetailRow label="Estado" value={estadoText} />
                        </div>
                        {canCollect && !isPaid && (
                          <ActionForm
                            mensajeExito="Cuota marcada como pagada"
                            action={marcarCuotaPagada.bind(null, installment.id)}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-border/50 bg-background/30 p-3.5"
                          >
                            <select name="method" defaultValue="TRANSFERENCIA" className="field py-2 text-xs" required>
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
                  {canCollect && <th className="text-right">Acción</th>}
                </tr>
              </thead>
              <tbody>
                {sale.installments.map((installment) => (
                  <tr key={installment.id}>
                    <td className="text-muted font-medium whitespace-nowrap">
                      {installment.numeroCuota}/{installment.totalCuotas}
                    </td>
                    <td className="text-muted font-medium whitespace-nowrap">{fmtDate.format(installment.dueDate)}</td>
                    <td className="text-right font-bold text-foreground whitespace-nowrap">
                      {sale.currency} {fmtMoney(Number(installment.amount))}
                    </td>
                    <td className="text-muted">
                      {installment.attributedTo ? partyLabels[installment.attributedTo] : "—"}
                    </td>
                    <td className="text-muted">{installment.pagareFirmado ? "Firmado" : "Sin pagaré"}</td>
                    <td className="text-muted">
                      {installment.status === "PAGADA" ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Cobrada{installment.paidAt ? ` (${fmtDate.format(installment.paidAt)})` : ""}
                          {installment.method ? ` — ${methodLabels[installment.method]}` : ""}
                        </span>
                      ) : (
                        "Pendiente"
                      )}
                    </td>
                    {canCollect && (
                      <td className="text-right">
                        {installment.status !== "PAGADA" && (
                          <ActionForm mensajeExito="Cuota marcada como pagada" action={marcarCuotaPagada.bind(null, installment.id)} className="inline-flex items-center gap-1.5">
                            <select name="method" defaultValue="TRANSFERENCIA" className="field w-auto py-1 text-xs" required>
                              <option value="EFECTIVO">Efectivo</option>
                              <option value="TRANSFERENCIA">Transferencia</option>
                            </select>
                            <button
                              type="submit"
                              className="rounded-lg border border-border px-3 py-1 text-xs font-semibold hover:bg-surface cursor-pointer"
                            >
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
      </div>

      {/* Reparto de Comisión */}
      <div className="space-y-3 pt-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Reparto de la Comisión</h2>
        {sale.commissionScheme ? (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-border/60 bg-surface p-5 text-xs sm:text-sm shadow-xs">
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Fondo de Reserva</dt>
              <dd className="font-semibold text-foreground mt-0.5">{sale.currency} {fmtMoney(Number(sale.reservaAmount))}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Agente Fijo ({sale.commissionScheme.agenteFijo.firstName})
              </dt>
              <dd className="font-semibold text-foreground mt-0.5">{sale.currency} {fmtMoney(Number(sale.agenteFijoAmount))}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Vendedor</dt>
              <dd className="font-semibold text-foreground mt-0.5">{sale.currency} {fmtMoney(Number(sale.vendedorAmount))}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Captador</dt>
              <dd className="font-semibold text-foreground mt-0.5">{sale.currency} {fmtMoney(Number(sale.captadorAmount))}</dd>
            </div>
            <div className="col-span-2 sm:col-span-4 border-t border-border/40 pt-3">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Inmobiliaria (Neto)</dt>
              <dd className="font-extrabold text-foreground text-sm mt-0.5">{sale.currency} {fmtMoney(Number(sale.agenciaAmount))}</dd>
            </div>
          </dl>
        ) : (
          <div className="rounded-2xl border border-dashed border-border/70 p-5 text-xs text-muted">
            Todavía no hay un esquema de comisiones de Venta configurado — esta venta se guardó sin repartir.
          </div>
        )}
      </div>

      {canCollect && (
        <div className="space-y-3 border-t border-border/40 pt-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Eliminar venta</h2>
          <p className="text-xs text-muted/90 max-w-xl">
            Solo para corregir una carga errónea. Se borra la venta con todo lo vinculado: sus cuotas de comisión
            {totalCobrado > 0 && ", los cobros ya confirmados (esa plata se descuenta de la Caja) y lo ya pagado a agentes por esta venta"}.
            No se puede deshacer.
          </p>
          <ConfirmDeleteButton
            mensajeExito="Venta eliminada"
            action={eliminarVenta.bind(null, sale.id)}
            triggerLabel="Eliminar venta definitivamente"
            triggerClassName="rounded-lg border border-rose-500/40 bg-rose-500/5 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            title="¿Eliminar esta venta?"
            description={
              totalCobrado > 0
                ? `Se va a borrar la venta de ${sale.unit.propertyCode} — ${sale.unit.address}, sus cuotas, y los ${sale.currency} ${fmtMoney(totalCobrado)} ya cobrados van a salir de la Caja. Esta acción no se puede deshacer.`
                : `Se va a borrar la venta de ${sale.unit.propertyCode} — ${sale.unit.address} y sus cuotas de comisión. Esta acción no se puede deshacer.`
            }
            confirmLabel="Sí, eliminar"
          />
        </div>
      )}
    </div>
  );
}
