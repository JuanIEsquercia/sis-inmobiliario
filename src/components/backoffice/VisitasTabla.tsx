import Link from "next/link";
import { finDeTurno } from "@/lib/visit-rules";
import { interesadoLabel, type VisitaLista } from "@/lib/visitas";
import { VisitaEstadoBadge } from "./VisitaEstadoBadge";
import { ResponsiveDataGrid } from "./ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "./MobileDetailModal";

const fmtDia = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

// Lista de tarjetas de visita. `sin` oculta la columna que ya es obvia
// por el contexto (en la ficha de la propiedad no hace falta repetirla).
export function VisitasTabla({
  visitas,
  sin = [],
  vacio = "No hay visitas.",
}: {
  visitas: VisitaLista[];
  sin?: ("propiedad" | "interesado" | "vendedor")[];
  vacio?: string;
}) {
  const mostrar = (c: "propiedad" | "interesado" | "vendedor") => !sin.includes(c);

  return (
    <ResponsiveDataGrid
      isEmpty={visitas.length === 0}
      emptyMessage={vacio}
      breakpoint={sin.length === 0 ? "xl" : "lg"}
      mobileCards={
        <>
          {visitas.map((v) => {
            const turno = `${fmtDia(v.date)} · ${v.slot}–${finDeTurno(v.slot)}`;
            const propiedadTitulo = v.listing.address ?? v.listing.contentTitle ?? v.listing.title;
            const llaveLabel = v.keyLocation === "INMOBILIARIA" ? "Inmobiliaria" : "Contacto";

            return (
              <div
                key={v.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs transition-colors hover:border-border"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/backoffice/visitas/${v.id}`}
                      className="text-sm font-bold text-foreground hover:text-accent transition-colors tabular-nums"
                    >
                      {turno}
                    </Link>
                    <VisitaEstadoBadge v={v} />
                  </div>

                  {mostrar("propiedad") && (
                    <p className="text-xs text-foreground/90 leading-snug">
                      {v.listing.code && <span className="font-semibold text-muted mr-1.5">{v.listing.code}</span>}
                      {propiedadTitulo}
                    </p>
                  )}

                  {mostrar("interesado") && (
                    <p className="text-xs text-muted truncate">
                      Interesado: <span className="font-medium text-foreground/80">{interesadoLabel(v)}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                  <span className="text-[11px] text-muted truncate">
                    {v.outcome?.name ? v.outcome.name : `Llave: ${llaveLabel}`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <MobileDetailModal
                      title={turno}
                      subtitle={mostrar("propiedad") ? propiedadTitulo : undefined}
                      badge={<VisitaEstadoBadge v={v} />}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="Turno" value={turno} highlight />
                        {mostrar("propiedad") && (
                          <DetailRow
                            label="Propiedad"
                            value={`${v.listing.code ? `${v.listing.code} · ` : ""}${propiedadTitulo}`}
                          />
                        )}
                        {mostrar("interesado") && <DetailRow label="Interesado" value={interesadoLabel(v)} />}
                        {mostrar("vendedor") && <DetailRow label="Vendedor" value={`@${v.vendedor.username}`} />}
                        <DetailRow label="Llave" value={llaveLabel} />
                        <DetailRow label="Resultado" value={v.outcome?.name ?? "—"} />
                      </div>
                      <Link
                        href={`/backoffice/visitas/${v.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir ficha de visita
                      </Link>
                    </MobileDetailModal>
                  </div>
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
              <th>Turno</th>
              {mostrar("propiedad") && <th>Propiedad</th>}
              {mostrar("interesado") && <th>Interesado</th>}
              {mostrar("vendedor") && <th>Vendedor</th>}
              <th>Llave</th>
              <th>Estado</th>
              <th>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {visitas.map((v) => (
              <tr key={v.id}>
                <td className="whitespace-nowrap">
                  <Link href={`/backoffice/visitas/${v.id}`} className="font-semibold text-foreground hover:text-accent hover:underline">
                    {fmtDia(v.date)} · {v.slot}–{finDeTurno(v.slot)}
                  </Link>
                </td>
                {mostrar("propiedad") && (
                  <td>
                    <span className="text-muted font-medium">{v.listing.code ?? "—"}</span>{" "}
                    <span className="text-foreground">{v.listing.address ?? v.listing.contentTitle ?? v.listing.title}</span>
                  </td>
                )}
                {mostrar("interesado") && <td className="text-muted">{interesadoLabel(v)}</td>}
                {mostrar("vendedor") && <td className="text-muted">@{v.vendedor.username}</td>}
                <td className="text-xs text-muted">{v.keyLocation === "INMOBILIARIA" ? "Inmobiliaria" : "Contacto"}</td>
                <td><VisitaEstadoBadge v={v} /></td>
                <td className="text-muted">{v.outcome?.name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
