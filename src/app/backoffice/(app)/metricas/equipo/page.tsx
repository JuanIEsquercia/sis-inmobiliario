import { requirePermission } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { PeriodoSelector } from "@/components/backoffice/PeriodoSelector";
import { TablaEquipo } from "@/components/backoffice/TablaEquipo";
import { resolverPeriodo, paramsDePeriodo } from "@/lib/periodo-caja";
import { getMetricasEquipo } from "@/lib/metricas-equipo";

const BASE = "/backoffice/metricas/equipo";

interface PageProps {
  searchParams: Promise<{ vista?: string; mes?: string; anio?: string; semestre?: string }>;
}

export default async function MetricasEquipoPage({ searchParams }: PageProps) {
  await requirePermission("metricas.equipo.ver");
  const sp = await searchParams;
  const periodo = resolverPeriodo(sp, new Date());
  const { usuarios, sinDato } = await getMetricasEquipo(periodo.desde, periodo.hasta);
  const todas = sinDato ? [...usuarios, sinDato] : usuarios;
  const qs = paramsDePeriodo(periodo);

  return (
    <div className="space-y-6">
      <div>
        <SeccionTabs ruta={BASE} />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Métricas del equipo</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted max-w-3xl leading-relaxed">
          Qué hizo cada usuario en {periodo.etiqueta.toLowerCase()}. Tocá un nombre para ver el detalle.
        </p>
      </div>

      <div className="rounded-2xl border border-border/60 bg-surface p-3 shadow-xs">
        <PeriodoSelector periodo={periodo} basePath={BASE} />
      </div>

      {sinDato && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-foreground leading-relaxed">
          Quién envía, cobra y paga al propietario se registra desde fines de diciembre de 2026. Lo anterior figura en{" "}
          <strong>Sin registrar quién</strong>.
        </p>
      )}

      <TablaEquipo filas={todas} qs={qs} etiqueta={periodo.etiqueta} />
    </div>
  );
}
