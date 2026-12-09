import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { getCreditChecksByCuit, consultantLabel, evaluarCheck } from "@/lib/central-deudores";
import { SITUACION_LABELS, situacionColorClass } from "@/lib/bcra";
import { ConfirmDeleteButton } from "@/components/backoffice/ConfirmDeleteButton";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { consultarCreditCheck, eliminarCreditCheck } from "../actions";

const fmtDateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" });

interface PageProps {
  params: Promise<{ cuit: string }>;
}

// Historial completo de un CUIT — todas las consultas guardadas, no
// solo la última (ver comentario en el modelo CreditCheck): es el
// resguardo si un agente se olvidó de adjuntar el PDF al contrato en su
// momento, o si hace falta volver a ver qué decía el BCRA en una fecha
// puntual.
export default async function HistorialCreditCheckPage({ params }: PageProps) {
  const profile = await requirePermission("central_deudores.consultar");
  const canDelete = profile.permissions.includes("central_deudores.eliminar");
  const { cuit } = await params;

  const checks = await getCreditChecksByCuit(cuit);
  if (checks.length === 0) notFound();

  const denominacion = checks.find((c) => c.denominacion)?.denominacion ?? null;

  return (
    <div>
      <RutaNavegacion
        migas={[
          { label: "Central de Deudores", href: "/backoffice/central-deudores" },
          { label: denominacion ?? cuit },
        ]}
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{denominacion ?? "Sin denominación AFIP"}</h1>
          <p className="font-mono text-sm text-muted">CUIT/CUIL {cuit}</p>
        </div>
        <ActionForm mensajeExito="Consulta realizada" action={consultarCreditCheck}>
          <input type="hidden" name="cuit" value={cuit} />
          <button type="submit" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-strong">
            Consultar de nuevo
          </button>
        </ActionForm>
      </div>

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">
        Historial de consultas ({checks.length})
      </h2>
      <ResponsiveDataGrid
        breakpoint="lg"
        mobileCards={
          <>
            {checks.map((c) => {
              const ev = evaluarCheck(c);
              const extras = [
                ev.peorHistorica !== null && ev.peorHistorica > 1 && `histórico: peor situación ${ev.peorHistorica}`,
                ev.chequesRechazados > 0 && `${ev.chequesRechazados} cheque(s) rechazado(s)`,
              ].filter(Boolean);

              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted">
                      <span>{fmtDateTime.format(c.consultedAt)}</span>
                      <span className="truncate">{consultantLabel(c.consultedBy)}</span>
                    </div>
                    <div>
                      {!c.found ? (
                        <span className="inline-block rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted">
                          Sin antecedentes
                        </span>
                      ) : c.situacionActual === null ? (
                        <span className={`inline-block rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(ev.revisar ? 2 : 1)}`}>
                          Sin deuda actual
                        </span>
                      ) : (
                        <span className={`inline-block rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(c.situacionActual)}`}>
                          Situación {c.situacionActual} — {SITUACION_LABELS[c.situacionActual]}
                        </span>
                      )}
                      {extras.length > 0 && <p className="mt-1 text-[11px] text-muted">{extras.join(" · ")}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 border-t border-border/40 pt-3">
                    <Link
                      href={`/backoffice/central-deudores/${cuit}/${c.id}`}
                      className="flex-1 inline-flex items-center justify-center rounded-xl border border-border bg-background/70 px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface transition-colors"
                    >
                      Ver detalle
                    </Link>
                    {canDelete && (
                      <ConfirmDeleteButton
                        mensajeExito="Consulta eliminada"
                        action={eliminarCreditCheck.bind(null, cuit, c.id)}
                        triggerClassName="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-muted hover:bg-surface hover:text-destructive cursor-pointer"
                        title="¿Eliminar esta consulta?"
                        description={`Se va a borrar esta consulta puntual del ${fmtDateTime.format(c.consultedAt)}. Las demás consultas de este CUIT quedan intactas.`}
                      />
                    )}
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
                <th>Fecha</th>
                <th>Situación</th>
                <th>Consultado por</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => {
                const ev = evaluarCheck(c);
                const extras = [
                  ev.peorHistorica !== null && ev.peorHistorica > 1 && `histórico: peor situación ${ev.peorHistorica}`,
                  ev.chequesRechazados > 0 && `${ev.chequesRechazados} cheque(s) rechazado(s)`,
                ].filter(Boolean);
                return (
                  <tr key={c.id}>
                    <td className="text-muted whitespace-nowrap">{fmtDateTime.format(c.consultedAt)}</td>
                    <td>
                      <span className="inline-flex flex-col items-start gap-1">
                        {!c.found ? (
                          <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs text-muted">Sin antecedentes</span>
                        ) : c.situacionActual === null ? (
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(ev.revisar ? 2 : 1)}`}>
                            Sin deuda actual
                          </span>
                        ) : (
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${situacionColorClass(c.situacionActual)}`}>
                            Situación {c.situacionActual} — {SITUACION_LABELS[c.situacionActual]}
                          </span>
                        )}
                        {extras.length > 0 && <span className="text-[11px] text-muted">{extras.join(" · ")}</span>}
                      </span>
                    </td>
                    <td className="text-muted">{consultantLabel(c.consultedBy)}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/backoffice/central-deudores/${cuit}/${c.id}`}
                          className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted hover:bg-surface hover:text-foreground"
                        >
                          Ver detalle
                        </Link>
                        {canDelete && (
                          <ConfirmDeleteButton
                            mensajeExito="Consulta eliminada"
                            action={eliminarCreditCheck.bind(null, cuit, c.id)}
                            triggerClassName="rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-foreground cursor-pointer"
                            title="¿Eliminar esta consulta?"
                            description={`Se va a borrar esta consulta puntual del ${fmtDateTime.format(c.consultedAt)}. Las demás consultas de este CUIT quedan intactas.`}
                          />
                        )}
                      </div>
                    </td>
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
