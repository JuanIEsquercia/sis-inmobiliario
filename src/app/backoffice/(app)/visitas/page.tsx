import Link from "next/link";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { requirePermission } from "@/lib/auth";
import { getAgents } from "@/lib/caja";
import { alcanceVisitas, getVisitas, puedeGestionarLlaves } from "@/lib/visitas";
import { ESTADO_VISITA_LABEL } from "@/lib/visit-rules";
import { VisitasTabla } from "@/components/backoffice/VisitasTabla";
import { PaginationBar } from "@/components/backoffice/PaginationBar";

interface PageProps {
  searchParams: Promise<{ vista?: string; vendedor?: string; codigo?: string; estado?: string; page?: string }>;
}

const VISTAS = [
  { value: "hoy", label: "Hoy" },
  { value: "abiertas", label: "Abiertas" },
  { value: "todas", label: "Todas" },
];

export default async function VisitasPage({ searchParams }: PageProps) {
  const profile = await requirePermission("visitas.pedir");
  const sp = await searchParams;
  const vista = VISTAS.some((v) => v.value === sp.vista) ? sp.vista! : "hoy";
  const page = Number(sp.page) || 1;
  const gestor = puedeGestionarLlaves(profile);

  const [{ items: visitas, total, totalPages }, agents] = await Promise.all([
    getVisitas({ ...sp, vista, page }, alcanceVisitas(profile)),
    gestor ? getAgents() : Promise.resolve([]),
  ]);

  const link = (v: string) => {
    const u = new URLSearchParams(
      Object.entries({ ...sp, vista: v }).filter(([k, x]) => k !== "page" && x) as [string, string][]
    );
    return `?${u.toString()}`;
  };

  return (
    <div className="space-y-5">
      <div>
        <SeccionTabs ruta="/backoffice/visitas" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Tarjetas de visita</h1>
            <p className="mt-1 text-xs sm:text-sm text-muted">
              {gestor ? "Todas las visitas de la inmobiliaria." : "Tus visitas."} Cada pedido de llave abre una tarjeta con todo lo que pasó, del pedido al cierre.
            </p>
          </div>
          <Link
            href="/backoffice/visitas/nueva"
            className="inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground shadow-sm shadow-accent/20 hover:bg-accent-strong transition-colors"
          >
            + Pedir llave
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-1 rounded-2xl border border-border/60 bg-surface p-1.5 shadow-xs w-fit">
        {VISTAS.map((v) => (
          <Link
            key={v.value}
            href={link(v.value)}
            className={`rounded-xl px-4 py-1.5 text-xs font-bold transition-colors ${
              vista === v.value ? "bg-accent text-accent-foreground shadow-xs" : "text-muted hover:text-foreground hover:bg-background"
            }`}
          >
            {v.label}
          </Link>
        ))}
      </div>

      <form className="rounded-2xl border border-border/60 bg-surface p-3.5 sm:p-4 shadow-xs grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="vista" value={vista} />
        <input name="codigo" defaultValue={sp.codigo} placeholder="Código de propiedad" className="field" />
        <select name="estado" defaultValue={sp.estado ?? ""} className="field">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADO_VISITA_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {gestor ? (
          <select name="vendedor" defaultValue={sp.vendedor ?? ""} className="field">
            <option value="">Todos los vendedores</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                @{a.username}
              </option>
            ))}
          </select>
        ) : (
          <span className="hidden lg:block" />
        )}
        <button
          type="submit"
          className="rounded-xl border border-border bg-background/70 px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface cursor-pointer transition-colors"
        >
          Filtrar
        </button>
      </form>

      <VisitasTabla
        visitas={visitas}
        sin={gestor ? [] : ["vendedor"]}
        vacio={vista === "hoy" ? "No hay visitas para hoy." : "No hay visitas con esos filtros."}
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} params={{ ...sp, vista }} />
    </div>
  );
}
