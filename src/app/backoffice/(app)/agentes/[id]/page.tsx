import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { requireSelfOrAgentesVerTodos, requireProfile } from "@/lib/auth";
import {
  getAgentDebtItems,
  getAgentDebtPayments,
  summarizeAgentBalance,
  sumPaymentsByCurrency,
  filterPaymentsByMonth,
} from "@/lib/agentes";
import { AgentDebtItemsTable } from "@/components/backoffice/AgentDebtItemsTable";
import { CustomMonthPicker } from "@/components/backoffice/CustomMonthPicker";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const monthNames = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const sourceLabels: Record<string, string> = {
  RENTAL_COMMISSION: "Alquiler",
  SALE: "Venta",
  APPRAISAL: "Tasación",
};
const roleLabels: Record<string, string> = {
  VENDEDOR: "Vendedor",
  CAPTADOR: "Captador",
  AGENTE_FIJO: "Agente fijo",
  TASACION: "Tasación",
};
const methodLabels: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
};

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mes?: string; anio?: string }>;
}

export default async function AgenteDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  await requireSelfOrAgentesVerTodos(id);
  const viewerProfile = await requireProfile();
  const canRegistrarPago = viewerProfile.permissions.includes("agentes.pagos.crear");

  // El agente y su cuenta corriente se piden juntos: los movimientos no
  // dependen de haber leído antes el nombre del agente.
  const [agent, debtItems, payments] = await Promise.all([
    withRetry(() =>
      prisma.profile.findUnique({ where: { id }, select: { id: true, firstName: true, lastName: true, username: true } })
    ),
    getAgentDebtItems(id),
    getAgentDebtPayments(id),
  ]);
  if (!agent) notFound();

  const sp = await searchParams;
  const now = new Date();
  const month = Number(sp.mes) || now.getUTCMonth() + 1;
  const year = Number(sp.anio) || now.getUTCFullYear();
  const monthFilter = { month, year };

  const balances = summarizeAgentBalance(debtItems, payments);
  const pagadoEnMes = sumPaymentsByCurrency(payments, monthFilter);
  const paymentsEnMes = filterPaymentsByMonth(payments, monthFilter);

  return (
    <div className="max-w-6xl">
      {viewerProfile.permissions.includes("agentes.ver_todos") && (
        <>
          <SeccionTabs ruta={`/backoffice/agentes/${agent.id}`} />
          <RutaNavegacion
            migas={[
              { label: "Pagos a agentes", href: "/backoffice/agentes" },
              { label: `${agent.lastName} ${agent.firstName}` },
            ]}
          />
        </>
      )}

      <h1 className="mb-1 text-xl font-semibold text-foreground">
        {agent.lastName} {agent.firstName}
      </h1>
      <p className="mb-4 text-sm text-muted">@{agent.username}</p>

      <div className="mb-6 flex items-center gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Período:</span>
        <CustomMonthPicker month={month} year={year} basePath={`/backoffice/agentes/${id}`} />
      </div>

      <div className="mb-8 flex flex-wrap gap-4">
        {balances.length === 0 ? (
          <p className="text-sm text-muted">Todavía no tiene ninguna operación con reparto asignado.</p>
        ) : (
          balances.map((b) => (
            <div key={b.currency} className="rounded-xl border border-border p-4 text-sm">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{b.currency}</p>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-6">
                  <span className="text-muted">Devengado</span>
                  <span className="text-foreground">{fmtMoney(b.debido)}</span>
                </div>
                <div className="flex items-center justify-between gap-6">
                  <span className="text-muted">Pagado (total)</span>
                  <span className="text-foreground">{fmtMoney(b.pagado)}</span>
                </div>
                <div className="flex items-center justify-between gap-6">
                  <span className="text-muted">Pagado en {monthNames[month - 1]}</span>
                  <span className="text-foreground">
                    {fmtMoney(pagadoEnMes.find((p) => p.currency === b.currency)?.total ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-6 border-t border-border pt-1 font-semibold">
                  <span className="text-foreground">Saldo</span>
                  <span className={b.saldo > 0 ? "text-accent" : "text-foreground"}>{fmtMoney(b.saldo)}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <section className="mb-8">
        <h2 className="mb-1 text-lg font-semibold text-foreground">De dónde viene lo devengado</h2>
        <p className="mb-3 text-xs text-muted">
          Cada línea es una operación puntual — el pago se imputa a esa línea, total o parcial, no a un total
          suelto.
        </p>
        <AgentDebtItemsTable agentId={id} debtItems={debtItems} canRegistrarPago={canRegistrarPago} />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-foreground">
          Pagos registrados en {monthNames[month - 1]} {year}
        </h2>
        <ResponsiveDataGrid
          isEmpty={paymentsEnMes.length === 0}
          emptyMessage="No se le registró ningún pago en este mes."
          breakpoint="lg"
          mobileCards={
            <>
              {paymentsEnMes.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-2.5 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-foreground">
                        {sourceLabels[p.sourceType]} · {roleLabels[p.role]}
                      </span>
                      <span className="block text-xs text-muted">{fmtDate.format(p.paidAt)}</span>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-foreground tabular-nums">
                      {p.currency} {fmtMoney(Number(p.amount))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-2.5">
                    <span className="text-xs text-muted truncate">
                      {p.method ? methodLabels[p.method] : "Sin medio"}
                    </span>
                    <MobileDetailModal
                      title={`${p.currency} ${fmtMoney(Number(p.amount))}`}
                      subtitle={`${sourceLabels[p.sourceType]} · ${roleLabels[p.role]}`}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Fecha" value={fmtDate.format(p.paidAt)} />
                        <DetailRow label="Imputado a" value={`${sourceLabels[p.sourceType]} · ${roleLabels[p.role]}`} />
                        <DetailRow label="Monto" value={`${p.currency} ${fmtMoney(Number(p.amount))}`} highlight />
                        <DetailRow label="Medio" value={p.method ? methodLabels[p.method] : "—"} />
                        <DetailRow label="Notas" value={p.notes ?? "—"} />
                      </div>
                    </MobileDetailModal>
                  </div>
                </div>
              ))}
            </>
          }
          table={
            <table className="bo-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Imputado a</th>
                  <th className="text-right">Monto</th>
                  <th>Medio</th>
                  <th>Notas</th>
                </tr>
              </thead>
              <tbody>
                {paymentsEnMes.map((p) => (
                  <tr key={p.id}>
                    <td className="text-muted whitespace-nowrap">{fmtDate.format(p.paidAt)}</td>
                    <td className="text-muted">
                      {sourceLabels[p.sourceType]} · {roleLabels[p.role]}
                    </td>
                    <td className="text-right font-semibold text-foreground whitespace-nowrap">
                      {p.currency} {fmtMoney(Number(p.amount))}
                    </td>
                    <td className="text-muted">{p.method ? methodLabels[p.method] : "—"}</td>
                    <td className="text-muted">{p.notes ?? "—"}</td>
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
