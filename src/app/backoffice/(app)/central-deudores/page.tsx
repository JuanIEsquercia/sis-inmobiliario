import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { requirePermission } from "@/lib/auth";
import { getLatestCreditChecksGrouped, consultantLabel, type CreditCheckGrouped } from "@/lib/central-deudores";
import { SITUACION_LABELS, situacionColorClass } from "@/lib/bcra";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import { SubmitButton } from "@/components/backoffice/SubmitButton";
import { consultarCreditCheck } from "./actions";

const fmtDateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" });

function SituacionBadge({ c, compact = false }: { c: CreditCheckGrouped; compact?: boolean }) {
  const extras = [
    c.peorHistorica !== null && c.peorHistorica > 1 && `histórico: peor situación ${c.peorHistorica}`,
    c.chequesRechazados > 0 && `${c.chequesRechazados} cheque${c.chequesRechazados === 1 ? "" : "s"} rechazado${c.chequesRechazados === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      {!c.found ? (
        <span className="inline-flex rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted">
          Sin antecedentes
        </span>
      ) : c.situacionActual === null ? (
        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${c.revisar ? situacionColorClass(2) : situacionColorClass(1)}`}>
          Sin deuda actual
        </span>
      ) : (
        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${situacionColorClass(c.situacionActual)}`}>
          {compact ? `Sit. ${c.situacionActual}` : `Situación ${c.situacionActual} — ${SITUACION_LABELS[c.situacionActual]}`}
        </span>
      )}
      {!compact && extras.length > 0 && <span className="text-[11px] text-muted">{extras.join(" · ")}</span>}
    </span>
  );
}

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function CentralDeDeudoresPage({ searchParams }: PageProps) {
  await requirePermission("central_deudores.consultar");
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const { items: checks, total, totalPages, paraRevisar, limpios } = await getLatestCreditChecksGrouped(page);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Central de Deudores (BCRA)</h1>
        <p className="mt-1 max-w-2xl text-xs sm:text-sm text-muted leading-relaxed">
          Consulta la situación crediticia de un postulante a inquilino o garante antes de armar el contrato.
          Si la persona no tiene antecedentes en el BCRA, es un resultado normal.
        </p>
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          title="Consultas CUIT"
          value={total}
          subtitle="Personas o empresas evaluadas"
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Sin Observaciones"
          value={limpios}
          subtitle="Sin antecedentes, o todo en situación 1 y sin cheques"
          badge={{ label: "Limpio", variant: "success" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Para Revisar"
          value={paraRevisar}
          subtitle="Situación > 1 (actual o en 24 meses) o cheques rechazados"
          badge={{ label: paraRevisar > 0 ? "Revisar" : "Sin morosos", variant: paraRevisar > 0 ? "warning" : "neutral" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          }
        />
      </div>

      {/* Formulario de Consulta */}
      <ActionForm
        mensajeExito="Consulta realizada"
        action={consultarCreditCheck}
        className="flex flex-col sm:flex-row sm:items-end gap-3 rounded-2xl border border-border/60 bg-surface p-5 shadow-xs"
      >
        <div className="flex flex-col gap-1.5 flex-1">
          <label htmlFor="cuit" className="text-xs font-semibold uppercase tracking-wider text-muted">
            CUIT / CUIL del postulante (11 dígitos)
          </label>
          <input
            id="cuit"
            name="cuit"
            type="text"
            inputMode="numeric"
            placeholder="20304050607"
            required
            className="field w-full sm:w-72"
          />
        </div>
        <SubmitButton
          pendingLabel="Consultando BCRA..."
          className="h-10 px-6 rounded-xl bg-accent text-xs font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent-strong transition-all cursor-pointer shadow-sm shrink-0 disabled:opacity-60 disabled:cursor-wait"
        >
          Consultar BCRA
        </SubmitButton>
      </ActionForm>

      <div className="space-y-4">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Consultas Recientes</h2>
          <p className="text-xs text-muted/80 mt-0.5">
            Muestra la consulta más reciente por CUIT. Las anteriores quedan archivadas en el historial.
          </p>
        </div>

        <ResponsiveDataGrid
          isEmpty={checks.length === 0}
          emptyMessage="Todavía no se hizo ninguna consulta de deudores."
          breakpoint="lg"
          mobileCards={
            <>
              {checks.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/central-deudores/${c.cuit}/${c.id}`}
                        className="font-mono text-sm font-bold text-accent hover:underline"
                      >
                        CUIT {c.cuit}
                      </Link>
                      <SituacionBadge c={c} compact />
                    </div>
                    <p className="text-xs font-medium text-foreground truncate">
                      {c.denominacion ?? "Denominación no disponible"}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                    <span className="text-[11px] text-muted">{fmtDateTime.format(c.consultedAt)}</span>
                    <MobileDetailModal
                      title={c.denominacion ?? `CUIT ${c.cuit}`}
                      subtitle={`CUIT/CUIL ${c.cuit}`}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Situación BCRA" value={<SituacionBadge c={c} />} />
                        <DetailRow label="Última consulta" value={fmtDateTime.format(c.consultedAt)} />
                        <DetailRow label="Consultado por" value={consultantLabel(c.consultedBy)} />
                        <DetailRow label="Consultas guardadas" value={c.totalConsultas} />
                      </div>
                      <Link
                        href={`/backoffice/central-deudores/${c.cuit}/${c.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir informe completo
                      </Link>
                      <Link
                        href={`/backoffice/central-deudores/${c.cuit}`}
                        className="flex w-full items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-background transition-colors"
                      >
                        Ver historial ({c.totalConsultas})
                      </Link>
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
                  <th>CUIT/CUIL</th>
                  <th>Nombre (AFIP)</th>
                  <th>Situación</th>
                  <th>Última consulta</th>
                  <th>Por</th>
                  <th className="text-right">Historial</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono whitespace-nowrap">
                      <Link href={`/backoffice/central-deudores/${c.cuit}/${c.id}`} className="font-bold text-accent hover:underline">
                        {c.cuit}
                      </Link>
                    </td>
                    <td className="text-foreground font-medium">{c.denominacion ?? "—"}</td>
                    <td>
                      <SituacionBadge c={c} />
                    </td>
                    <td className="text-muted whitespace-nowrap">{fmtDateTime.format(c.consultedAt)}</td>
                    <td className="text-muted">{consultantLabel(c.consultedBy)}</td>
                    <td className="text-right whitespace-nowrap">
                      <Link
                        href={`/backoffice/central-deudores/${c.cuit}`}
                        className="rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-foreground font-medium"
                      >
                        Ver historial {c.totalConsultas > 1 && `(${c.totalConsultas})`}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />

        <PaginationBar page={page} totalPages={totalPages} total={total} />
      </div>
    </div>
  );
}
