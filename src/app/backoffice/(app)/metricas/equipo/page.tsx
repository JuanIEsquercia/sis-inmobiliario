import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { PeriodoSelector } from "@/components/backoffice/PeriodoSelector";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { resolverPeriodo, paramsDePeriodo } from "@/lib/periodo-caja";
import { getMetricasEquipo, totalDeFila, type FilaEquipo, type PorMoneda } from "@/lib/metricas-equipo";

const BASE = "/backoffice/metricas/equipo";
const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });

interface PageProps {
  searchParams: Promise<{ vista?: string; mes?: string; anio?: string; semestre?: string }>;
}

const COLUMNAS: { clave: keyof FilaEquipo; titulo: string; ayuda: string }[] = [
  { clave: "liquidacionesEnviadas", titulo: "Liquidaciones enviadas", ayuda: "Liquidaciones que envió al inquilino" },
  { clave: "cobros", titulo: "Cobros registrados", ayuda: "Uno por liquidación cobrada" },
  { clave: "pagosPropietario", titulo: "Pagos a propietarios", ayuda: "Giros al propietario registrados" },
  { clave: "actualizaciones", titulo: "Actualizaciones", ayuda: "Actualizaciones de alquiler aplicadas" },
  { clave: "contratosCargados", titulo: "Contratos cargados", ayuda: "Contratos que dio de alta" },
  { clave: "documentos", titulo: "Documentos", ayuda: "Documentos de contrato subidos" },
];

function Montos({ m }: { m: PorMoneda }) {
  const filas = Object.entries(m).filter(([, v]) => v !== 0).sort();
  if (filas.length === 0) return <span className="text-muted">—</span>;
  return (
    <>
      {filas.map(([c, v]) => (
        <span key={c} className="block tabular-nums">
          {c} {fmt(v)}
        </span>
      ))}
    </>
  );
}

function Numero({ n }: { n: number }) {
  return n === 0 ? <span className="text-muted/60">0</span> : <span className="font-semibold text-foreground">{fmt(n)}</span>;
}

function sumarFilas(filas: FilaEquipo[]) {
  const total = { monto: {} as PorMoneda } as Record<string, number> & { monto: PorMoneda };
  for (const c of COLUMNAS) total[c.clave] = filas.reduce((s, f) => s + (f[c.clave] as number), 0);
  for (const f of filas)
    for (const [mon, v] of Object.entries(f.montoCobrado)) total.monto[mon] = (total.monto[mon] ?? 0) + v;
  return total;
}

export default async function MetricasEquipoPage({ searchParams }: PageProps) {
  await requirePermission("metricas.equipo.ver");
  const sp = await searchParams;
  const periodo = resolverPeriodo(sp, new Date());
  const { usuarios, sinDato } = await getMetricasEquipo(periodo.desde, periodo.hasta);
  const todas = sinDato ? [...usuarios, sinDato] : usuarios;
  const total = sumarFilas(todas);
  const qs = paramsDePeriodo(periodo);
  const hayAlgo = todas.some((f) => totalDeFila(f) > 0);

  return (
    <div className="space-y-6">
      <div>
        <SeccionTabs ruta={BASE} />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Métricas del equipo</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted max-w-3xl leading-relaxed">
          Qué hizo cada usuario en {periodo.etiqueta.toLowerCase()}: liquidaciones, cobros, pagos a propietarios y el resto
          del trabajo de administración. Tocá un nombre para ver el detalle.
        </p>
      </div>

      <div className="rounded-2xl border border-border/60 bg-surface p-3 shadow-xs">
        <PeriodoSelector periodo={periodo} basePath={BASE} />
      </div>

      {sinDato && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-foreground leading-relaxed">
          Quién envía cada liquidación, quién registra cada cobro y quién registra el pago al propietario se guarda desde
          fines de diciembre de 2026. Lo anterior figura en la fila <strong>Sin registrar quién</strong>, para que los
          totales del período cierren.
        </p>
      )}

      <ResponsiveDataGrid
        isEmpty={!hayAlgo}
        emptyMessage={`No hay actividad registrada en ${periodo.etiqueta.toLowerCase()}.`}
        breakpoint="lg"
        mobileCards={
          <>
            {todas.map((f) => (
              <div key={f.profileId ?? "sin-dato"} className="rounded-2xl border border-border/60 bg-surface p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                  {f.profileId ? (
                    <Link href={`${BASE}/${f.profileId}?${qs}`} className="text-sm font-bold text-accent hover:underline">
                      {f.nombre}
                    </Link>
                  ) : (
                    <span className="text-sm font-bold text-muted">{f.nombre}</span>
                  )}
                  {!f.activo && <span className="text-[10px] font-bold uppercase text-muted">Inactivo</span>}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {COLUMNAS.map((c) => (
                    <div key={c.clave} className="rounded-xl border border-border/40 bg-background/50 p-2">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">{c.titulo}</dt>
                      <dd className="text-sm">
                        <Numero n={f[c.clave] as number} />
                      </dd>
                    </div>
                  ))}
                  <div className="col-span-2 rounded-xl border border-border/40 bg-background/50 p-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-muted">Monto cobrado</dt>
                    <dd className="text-sm font-semibold text-foreground">
                      <Montos m={f.montoCobrado} />
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </>
        }
        table={
          <table className="bo-table">
            <thead>
              <tr>
                <th>Usuario</th>
                {COLUMNAS.map((c) => (
                  <th key={c.clave} className="text-right" title={c.ayuda}>
                    {c.titulo}
                  </th>
                ))}
                <th className="text-right" title="Suma de los cobros registrados">
                  Monto cobrado
                </th>
              </tr>
            </thead>
            <tbody>
              {todas.map((f) => (
                <tr key={f.profileId ?? "sin-dato"} className={f.profileId ? "" : "bg-background/40"}>
                  <td>
                    {f.profileId ? (
                      <Link href={`${BASE}/${f.profileId}?${qs}`} className="font-semibold text-accent hover:underline">
                        {f.nombre}
                      </Link>
                    ) : (
                      <span className="font-semibold text-muted">{f.nombre}</span>
                    )}
                    {!f.activo && <span className="ml-2 text-[10px] font-bold uppercase text-muted">Inactivo</span>}
                  </td>
                  {COLUMNAS.map((c) => (
                    <td key={c.clave} className="text-right tabular-nums">
                      <Numero n={f[c.clave] as number} />
                    </td>
                  ))}
                  <td className="text-right text-foreground">
                    <Montos m={f.montoCobrado} />
                  </td>
                </tr>
              ))}
              <tr className="bg-background/60 font-bold">
                <td className="text-foreground">Total</td>
                {COLUMNAS.map((c) => (
                  <td key={c.clave} className="text-right tabular-nums text-foreground">
                    {fmt(total[c.clave])}
                  </td>
                ))}
                <td className="text-right text-foreground">
                  <Montos m={total.monto} />
                </td>
              </tr>
            </tbody>
          </table>
        }
      />
    </div>
  );
}
