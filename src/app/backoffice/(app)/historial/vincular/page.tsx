import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { requirePermission } from "@/lib/auth";
import { getVinculacionesHistorial, type EstadoVinculo } from "@/lib/propiedades";
import type { Coincidencia } from "@/lib/vinculacion";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { SubmitButton } from "@/components/backoffice/SubmitButton";
import { EstadoPropiedadBadge } from "@/components/backoffice/EstadoPropiedadBadge";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { desvincularUnidad, vincularCoincidentes, vincularUnidad } from "../actions";

const COINCIDENCIA: Record<Coincidencia, { label: string; clase: string }> = {
  coincide: { label: "Misma dirección", clase: "text-emerald-700 dark:text-emerald-400" },
  parecida: { label: "Dirección parecida: revisar", clase: "text-amber-700 dark:text-amber-400" },
  distinta: { label: "Dirección distinta: revisar", clase: "text-destructive" },
};

const ESTADO: Record<EstadoVinculo, string> = {
  vinculada: "Vinculada",
  "para-vincular": "Para vincular",
  "sin-ficha": "Sin ficha con ese código",
};

const botonChico = "rounded-lg border border-border px-3 py-1 text-xs font-semibold hover:bg-surface cursor-pointer";

// Une cada propiedad del Historial (contratos, ventas y tasaciones
// cargados a mano) con su ficha, por código. Así la ficha muestra toda la
// historia de la propiedad y el Historial queda con los códigos normalizados.
export default async function VincularHistorialPage() {
  await requirePermission("historial.editar");
  const filas = await getVinculacionesHistorial();
  const cuenta = (e: EstadoVinculo) => filas.filter((f) => f.estado === e).length;
  const automaticas = filas.filter((f) => f.estado === "para-vincular" && f.coincidencia !== "distinta").length;
  const orden: EstadoVinculo[] = ["para-vincular", "sin-ficha", "vinculada"];

  return (
    <div className="max-w-6xl">
      <RutaNavegacion
        migas={[
          { label: "Historial", href: "/backoffice/historial" },
          { label: "Vincular con las fichas" },
        ]}
      />
      <h1 className="mb-1 text-xl font-semibold text-foreground">Vincular el Historial con las fichas</h1>
      <p className="mb-4 text-sm text-muted">
        Cada propiedad del Historial se une a su ficha por código (&quot;GARC1-359&quot; es la 359). Al vincular, el código del
        Historial queda normalizado y la ficha muestra sus contratos, ventas y tasaciones.
      </p>
      <p className="mb-4 text-sm text-muted">
        La dirección pasa a ser la de la ficha y la que tenía el Historial se guarda en sus notas (con el piso, la UF o la
        manzana). Las de dirección distinta se revisan una por una.
      </p>
      <p className="mb-4 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-muted">
        <b className="text-foreground">Loteos y desarrollos:</b> una misma ficha puede tener varias unidades (cada lote o
        departamento vendido o alquilado). En esos casos la dirección del Historial es la de la unidad exacta (&quot;lote 1
        manzana 3&quot;, &quot;9° B&quot;): vinculá conservando la del Historial.
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-xl border border-border p-4 text-sm">
        <span>Vinculadas: <b>{cuenta("vinculada")}</b></span>
        <span>Para vincular: <b>{cuenta("para-vincular")}</b></span>
        <span>Sin ficha: <b>{cuenta("sin-ficha")}</b></span>
        {automaticas > 0 && (
          <ActionForm action={vincularCoincidentes} mensajeExito="Vinculadas las que coinciden" className="ml-auto">
            <SubmitButton pendingLabel="Vinculando..." className="rounded-lg bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer">
              Vincular las {automaticas} con dirección igual o parecida
            </SubmitButton>
          </ActionForm>
        )}
      </div>

      {orden.map((estado) => {
        const grupo = filas.filter((f) => f.estado === estado);
        if (grupo.length === 0) return null;
        return (
          <section key={estado} className="mb-8">
            <h2 className="mb-2 text-base font-semibold text-foreground">{ESTADO[estado]} ({grupo.length})</h2>
            <ResponsiveDataGrid
              breakpoint="lg"
              mobileCards={
                <>
                  {grupo.map(({ unidad: u, ficha, coincidencia, unidadesDeLaFicha }) => (
                    <div
                      key={u.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                    >
                      <div className="space-y-2">
                        <div>
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Historial</span>
                          <Link href={`/backoffice/historial/${u.id}`} className="text-sm font-bold text-foreground hover:text-accent">
                            {u.address}
                          </Link>
                          <span className="block text-xs text-muted">
                            código {u.propertyCode} · {u._count.contracts} cont., {u._count.sales} vent., {u._count.appraisals} tas.
                          </span>
                        </div>

                        {ficha && (
                          <div className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Ficha</span>
                            <Link href={`/backoffice/propiedades/${ficha.id}`} className="block text-xs font-semibold text-foreground hover:underline">
                              {ficha.code} · {ficha.address ?? ficha.contentTitle ?? ficha.title}
                            </Link>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <EstadoPropiedadBadge estado={ficha.status} />
                              <span className="text-[11px] text-muted">{ficha.propertyType}</span>
                              {unidadesDeLaFicha > (estado === "vinculada" ? 1 : 0) && (
                                <span className="text-[11px] text-muted">
                                  · +{estado === "vinculada" ? unidadesDeLaFicha - 1 : unidadesDeLaFicha} u.
                                </span>
                              )}
                            </div>
                            <p className={`pt-1 text-xs font-semibold ${COINCIDENCIA[coincidencia].clase}`}>
                              {COINCIDENCIA[coincidencia].label}
                            </p>
                          </div>
                        )}
                      </div>

                      {((estado === "para-vincular" && ficha) || estado === "vinculada") && (
                        <div className="flex flex-col gap-2 border-t border-border/40 pt-3">
                          {estado === "para-vincular" && ficha && (
                            <>
                              {coincidencia === "distinta" && (
                                <ActionForm action={vincularUnidad.bind(null, u.id, ficha.id, false)} mensajeExito="Vinculada">
                                  <SubmitButton className={`${botonChico} w-full py-2`}>
                                    Vincular conservando la del Historial (unidad exacta)
                                  </SubmitButton>
                                </ActionForm>
                              )}
                              <ActionForm action={vincularUnidad.bind(null, u.id, ficha.id, true)} mensajeExito="Vinculada">
                                <SubmitButton className={`${botonChico} w-full py-2`}>
                                  {coincidencia === "distinta" ? "Vincular con la dirección de la ficha" : "Vincular"}
                                </SubmitButton>
                              </ActionForm>
                            </>
                          )}
                          {estado === "vinculada" && (
                            <ActionForm action={desvincularUnidad.bind(null, u.id)} mensajeExito="Desvinculada">
                              <SubmitButton className={`${botonChico} w-full py-2`}>Desvincular</SubmitButton>
                            </ActionForm>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </>
              }
              table={
                <table className="bo-table">
                  <thead>
                    <tr>
                      <th>Historial</th>
                      <th>Ficha</th>
                      <th>Dirección</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.map(({ unidad: u, ficha, coincidencia, unidadesDeLaFicha }) => (
                      <tr key={u.id} className="align-top">
                        <td>
                          <Link href={`/backoffice/historial/${u.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">{u.address}</Link>
                          <span className="block text-xs text-muted">
                            código {u.propertyCode} · {u._count.contracts} contrato(s), {u._count.sales} venta(s), {u._count.appraisals} tasación(es)
                          </span>
                        </td>
                        <td>
                          {ficha ? (
                            <>
                              <Link href={`/backoffice/propiedades/${ficha.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                                {ficha.code} · {ficha.address ?? ficha.contentTitle ?? ficha.title}
                              </Link>
                              <span className="mt-1 flex flex-wrap items-center gap-2">
                                <EstadoPropiedadBadge estado={ficha.status} />
                                <span className="text-xs text-muted">{ficha.propertyType}</span>
                                {unidadesDeLaFicha > (estado === "vinculada" ? 1 : 0) && (
                                  <span className="text-xs text-muted">
                                    · ya tiene {estado === "vinculada" ? unidadesDeLaFicha - 1 : unidadesDeLaFicha} unidad(es) más
                                  </span>
                                )}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className={`text-xs font-semibold ${ficha ? COINCIDENCIA[coincidencia].clase : "text-muted"}`}>
                          {ficha ? COINCIDENCIA[coincidencia].label : ""}
                        </td>
                        <td className="text-right">
                          {estado === "para-vincular" && ficha && (
                            <div className="flex flex-col items-end gap-1.5">
                              {coincidencia === "distinta" && (
                                <ActionForm action={vincularUnidad.bind(null, u.id, ficha.id, false)} mensajeExito="Vinculada">
                                  <SubmitButton className={botonChico}>Vincular conservando la del Historial (unidad exacta)</SubmitButton>
                                </ActionForm>
                              )}
                              <ActionForm action={vincularUnidad.bind(null, u.id, ficha.id, true)} mensajeExito="Vinculada">
                                <SubmitButton className={botonChico}>
                                  {coincidencia === "distinta" ? "Vincular con la dirección de la ficha" : "Vincular"}
                                </SubmitButton>
                              </ActionForm>
                            </div>
                          )}
                          {estado === "vinculada" && (
                            <ActionForm action={desvincularUnidad.bind(null, u.id)} mensajeExito="Desvinculada">
                              <SubmitButton className={botonChico}>Desvincular</SubmitButton>
                            </ActionForm>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
            />
          </section>
        );
      })}
    </div>
  );
}
