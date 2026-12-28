import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { PeriodoSelector } from "@/components/backoffice/PeriodoSelector";
import { resolverPeriodo, paramsDePeriodo } from "@/lib/periodo-caja";
import { getActividadDeUsuario, type ItemActividad } from "@/lib/metricas-equipo";

const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
const fmtMomento = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});
const fmtDia = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" });

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vista?: string; mes?: string; anio?: string; semestre?: string }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Item({ it }: { it: ItemActividad }) {
  return (
    <li className="flex items-start justify-between gap-3 border-b border-border/40 py-2.5 last:border-0">
      <div className="min-w-0">
        <Link href={it.href} className="text-sm font-semibold text-accent hover:underline">
          {it.titulo}
        </Link>
        {it.detalle && <p className="text-xs text-muted truncate">{it.detalle}</p>}
      </div>
      <div className="flex-none text-right">
        {it.monto && (
          <span className="block text-sm font-bold tabular-nums text-foreground">
            {it.monto.moneda} {fmtMoney(it.monto.valor)}
          </span>
        )}
        <span className="block text-xs text-muted">{(it.soloFecha ? fmtDia : fmtMomento).format(it.fecha)}</span>
      </div>
    </li>
  );
}

export default async function ActividadUsuarioPage({ params, searchParams }: PageProps) {
  await requirePermission("metricas.equipo.ver");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const periodo = resolverPeriodo(sp, new Date());
  const actividad = await getActividadDeUsuario(id, periodo.desde, periodo.hasta);
  if (!actividad) notFound();

  const base = `/backoffice/metricas/equipo/${id}`;
  const conItems = actividad.secciones.filter((s) => s.items.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <SeccionTabs ruta="/backoffice/metricas/equipo" />
        <Link
          href={`/backoffice/metricas/equipo?${paramsDePeriodo(periodo)}`}
          className="text-xs font-semibold text-muted hover:text-foreground"
        >
          ← Volver al equipo
        </Link>
        <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-foreground">{actividad.nombre}</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">Lo que hizo en {periodo.etiqueta.toLowerCase()}.</p>
      </div>

      <div className="rounded-2xl border border-border/60 bg-surface p-3 shadow-xs">
        <PeriodoSelector periodo={periodo} basePath={base} />
      </div>

      <div className="flex flex-wrap gap-2">
        {actividad.secciones.map((s) => (
          <span
            key={s.titulo}
            className="rounded-xl border border-border/60 bg-surface px-3 py-1.5 text-xs text-muted shadow-xs"
          >
            {s.titulo}: <strong className="text-foreground">{s.items.length}</strong>
          </span>
        ))}
      </div>

      {conItems.length === 0 ? (
        <div className="rounded-2xl border border-border/60 bg-surface p-10 text-center shadow-xs">
          <p className="text-sm text-muted">Sin actividad registrada en {periodo.etiqueta.toLowerCase()}.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {conItems.map((s) => (
            <section key={s.titulo} className="rounded-2xl border border-border/60 bg-surface p-4 shadow-xs">
              <h2 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">
                {s.titulo} ({s.items.length})
              </h2>
              <ul>
                {s.items.map((it, i) => (
                  <Item key={i} it={it} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
