import { requirePermission } from "@/lib/auth";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getProjection, getProjectionSettings } from "@/lib/caja";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { guardarProjectionSettings } from "../actions";

const monthNames = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const MONTHS_AHEAD = 6;

export default async function ProyeccionPage() {
  const profile = await requirePermission("caja.proyeccion.ver");
  const canConfigure = profile.permissions.includes("caja.proyeccion.configurar");

  const [months, settings] = await Promise.all([getProjection(MONTHS_AHEAD), getProjectionSettings()]);

  const currencies = new Set<string>();
  for (const m of months) {
    for (const c of m.cobranzaByCurrency.keys()) currencies.add(c);
    for (const c of m.renovacionesByCurrency.keys()) currencies.add(c);
    for (const c of m.gastosFijosByCurrency.keys()) currencies.add(c);
  }

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/proyeccion" />

      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Proyección Financiera</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
          Proyección plana a {MONTHS_AHEAD} meses basada en contratos pactados, renovaciones y gastos fijos.
          El neto proyecta <strong className="text-foreground font-semibold">lo que gana la inmobiliaria</strong> (honorarios
          de administración + comisión de renovación − gastos fijos), no la cobranza total: lo que paga el inquilino
          es casi todo del propietario y solo pasa por nosotros.
        </p>
      </div>

      <section className="rounded-2xl border border-dashed border-border/70 bg-surface/40 p-4 sm:p-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted mb-2">Banda de Corrección por Indexación</h2>
        <p className="text-xs text-muted/90 mb-4 leading-relaxed">
          Estimación adicional por aumentos de indexación pendientes sobre el monto pactado vigente hoy.
        </p>
        {canConfigure ? (
          <ActionForm mensajeExito="Proyección guardada" action={guardarProjectionSettings} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="min" className="text-xs font-medium text-muted">
                % Mínimo
              </label>
              <input
                id="min"
                name="indexationCorrectionMinPercent"
                type="number"
                step="0.1"
                required
                defaultValue={settings.indexationCorrectionMinPercent}
                className="field w-28"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="max" className="text-xs font-medium text-muted">
                % Máximo
              </label>
              <input
                id="max"
                name="indexationCorrectionMaxPercent"
                type="number"
                step="0.1"
                required
                defaultValue={settings.indexationCorrectionMaxPercent}
                className="field w-28"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl border border-border bg-surface text-xs font-semibold text-foreground hover:bg-background transition-colors cursor-pointer"
            >
              Guardar Ajustes
            </button>
          </ActionForm>
        ) : (
          <p className="text-sm font-bold text-foreground">
            {settings.indexationCorrectionMinPercent}% – {settings.indexationCorrectionMaxPercent}%
          </p>
        )}
      </section>

      {currencies.size === 0 ? (
        <div className="rounded-2xl border border-border/60 bg-surface p-12 text-center">
          <p className="text-sm text-muted">No hay alquileres vigentes ni gastos fijos para proyectar.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {[...currencies].sort().map((currency) => (
            <div key={currency} className="space-y-3">
              <h2 className="text-base font-extrabold text-foreground uppercase tracking-wider flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-accent" />
                Moneda: {currency}
              </h2>

              <ResponsiveDataGrid
                isEmpty={false}
                breakpoint="xl"
                mobileCards={
                  <>
                    {months.map((m) => {
                      const cobranza = m.cobranzaByCurrency.get(currency) ?? 0;
                      const honorarios = m.honorariosByCurrency.get(currency) ?? 0;
                      const renovacion = m.renovacionesByCurrency.get(currency) ?? 0;
                      const gastosFijos = m.gastosFijosByCurrency.get(currency) ?? 0;
                      const neto = honorarios + renovacion - gastosFijos;
                      const bandaMin = honorarios * (1 + settings.indexationCorrectionMinPercent / 100);
                      const bandaMax = honorarios * (1 + settings.indexationCorrectionMaxPercent / 100);
                      const mesLabel = `${monthNames[m.month - 1]} ${m.year}`;

                      return (
                        <div
                          key={`${m.year}-${m.month}`}
                          className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-sm font-bold text-foreground">{mesLabel}</span>
                              <span className="block text-xs text-muted tabular-nums">
                                Hon.: {currency} {fmtMoney(honorarios)}
                              </span>
                            </div>
                            <span className="shrink-0 rounded-lg bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent tabular-nums">
                              Neto {currency} {fmtMoney(neto)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                            <span className="text-[11px] text-muted tabular-nums truncate">
                              Cobranza: {currency} {fmtMoney(cobranza)}
                            </span>
                            <MobileDetailModal title={`Proyección ${mesLabel}`} subtitle={`Moneda ${currency}`} triggerLabel="Detalle">
                              <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                                <DetailRow label="Honorarios adm." value={`${currency} ${fmtMoney(honorarios)}`} />
                                <DetailRow
                                  label={`Estimado (+${settings.indexationCorrectionMinPercent}/+${settings.indexationCorrectionMaxPercent}%)`}
                                  value={honorarios > 0 ? `${fmtMoney(bandaMin)} – ${fmtMoney(bandaMax)}` : "—"}
                                />
                                <DetailRow label="Comisión renovación" value={renovacion > 0 ? `${currency} ${fmtMoney(renovacion)}` : "—"} />
                                <DetailRow label="Gastos fijos" value={gastosFijos > 0 ? `− ${currency} ${fmtMoney(gastosFijos)}` : "—"} />
                                <DetailRow label="Neto proyectado" value={`${currency} ${fmtMoney(neto)}`} highlight />
                                <DetailRow label="Cobranza administrada" value={cobranza > 0 ? `${currency} ${fmtMoney(cobranza)}` : "—"} />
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
                        <th>Mes</th>
                        <th className="text-right">Honorarios adm.</th>
                        <th className="text-right">
                          Estimado (+{settings.indexationCorrectionMinPercent}/+{settings.indexationCorrectionMaxPercent}%)
                        </th>
                        <th className="text-right">Comisión renovación</th>
                        <th className="text-right">Gastos fijos</th>
                        <th className="text-right">Neto proyectado</th>
                        <th className="text-right font-normal normal-case text-muted/70">Cobranza administrada</th>
                      </tr>
                    </thead>
                    <tbody>
                      {months.map((m) => {
                        const cobranza = m.cobranzaByCurrency.get(currency) ?? 0;
                        const honorarios = m.honorariosByCurrency.get(currency) ?? 0;
                        const renovacion = m.renovacionesByCurrency.get(currency) ?? 0;
                        const gastosFijos = m.gastosFijosByCurrency.get(currency) ?? 0;
                        const neto = honorarios + renovacion - gastosFijos;
                        const bandaMin = honorarios * (1 + settings.indexationCorrectionMinPercent / 100);
                        const bandaMax = honorarios * (1 + settings.indexationCorrectionMaxPercent / 100);
                        return (
                          <tr key={`${m.year}-${m.month}`}>
                            <td className="text-muted font-medium whitespace-nowrap">
                              {monthNames[m.month - 1]} {m.year}
                            </td>
                            <td className="text-right font-semibold text-foreground whitespace-nowrap">{fmtMoney(honorarios)}</td>
                            <td className="text-right text-muted whitespace-nowrap">
                              {honorarios > 0 ? `${fmtMoney(bandaMin)} – ${fmtMoney(bandaMax)}` : "—"}
                            </td>
                            <td className="text-right text-muted whitespace-nowrap">{renovacion > 0 ? fmtMoney(renovacion) : "—"}</td>
                            <td className="text-right text-muted whitespace-nowrap">{gastosFijos > 0 ? `− ${fmtMoney(gastosFijos)}` : "—"}</td>
                            <td className="text-right font-bold text-foreground whitespace-nowrap">{fmtMoney(neto)}</td>
                            <td className="text-right text-muted/70 whitespace-nowrap">{cobranza > 0 ? fmtMoney(cobranza) : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
