import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { ESTADOS, OPERACIONES, ORIGEN_LABEL, getPropiedades } from "@/lib/propiedades";
import { formatPrice, operationLabel } from "@/lib/format";
import { propertyImageSrc } from "@/lib/property-images";
import { SearchField } from "@/components/backoffice/SearchField";
import { EstadoPropiedadBadge } from "@/components/backoffice/EstadoPropiedadBadge";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";

interface PageProps {
  searchParams: Promise<{ q?: string; estado?: string; operacion?: string; origen?: string; publicada?: string; page?: string }>;
}

export default async function PropiedadesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("propiedades.ver");
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const { items, total, totalPages } = await getPropiedades({ ...sp, page });
  const canEditar = profile.permissions.includes("propiedades.editar");

  const params = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "page" && v) as [string, string][]);
    u.set("page", String(p));
    return `?${u.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Propiedades</h1>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Ficha de cada propiedad: lo que se publica en el sitio y los datos internos (estado, captador, notas).
          </p>
        </div>
        {canEditar && (
          <Link
            href="/backoffice/propiedades/nueva"
            className="inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground shadow-sm shadow-accent/20 hover:bg-accent-strong transition-colors"
          >
            + Nueva propiedad
          </Link>
        )}
      </div>

      <form className="rounded-2xl border border-border/60 bg-surface p-3.5 sm:p-4 shadow-xs grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2">
          <SearchField defaultValue={sp.q} placeholder="Código, dirección o título..." />
        </div>
        <select name="estado" defaultValue={sp.estado ?? ""} className="field">
          <option value="">Todos los estados</option>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
        <select name="operacion" defaultValue={sp.operacion ?? ""} className="field">
          <option value="">Venta y alquiler</option>
          {OPERACIONES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select name="publicada" defaultValue={sp.publicada ?? ""} className="field">
          <option value="">Publicadas y no</option>
          <option value="si">Publicadas en el sitio</option>
          <option value="no">No publicadas</option>
        </select>
        <div className="flex gap-2">
          <select name="origen" defaultValue={sp.origen ?? ""} className="field flex-1">
            <option value="">Todo origen</option>
            <option value="ADINCO">Adinco</option>
            <option value="PROPIA">Propias</option>
          </select>
          <button
            type="submit"
            className="rounded-xl border border-border bg-background/70 px-3.5 text-xs font-semibold text-foreground hover:bg-surface cursor-pointer transition-colors"
          >
            Filtrar
          </button>
        </div>
      </form>

      <div>
        <p className="mb-3 text-xs font-medium text-muted">{total} propiedad(es)</p>

        <ResponsiveDataGrid
          isEmpty={items.length === 0}
          emptyMessage="No hay propiedades con esos filtros."
          breakpoint="lg"
          mobileCards={
            <>
              {items.map((p) => {
                const title = p.address ?? p.contentTitle ?? p.title;
                const priceText = formatPrice({ ...p, hidePrice: false });
                const captadorText = p.captadorAgent ? `@${p.captadorAgent.username}` : "Inmobiliaria";

                return (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs transition-colors hover:border-border"
                  >
                    <div className="flex items-start gap-3">
                      <Link href={`/backoffice/propiedades/${p.id}`} className="shrink-0">
                        {p.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- miniatura ya en tamaño final
                          <img
                            src={propertyImageSrc(p.images[0], "miniatura")}
                            alt=""
                            className="h-14 w-18 rounded-xl object-cover border border-border/40"
                            loading="lazy"
                          />
                        ) : (
                          <span className="flex h-14 w-18 items-center justify-center rounded-xl bg-background text-[10px] text-muted border border-border/40">
                            Sin foto
                          </span>
                        )}
                      </Link>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/backoffice/propiedades/${p.id}`}
                            className="text-sm font-bold text-foreground hover:text-accent line-clamp-2 leading-snug"
                          >
                            {title}
                          </Link>
                          <EstadoPropiedadBadge estado={p.status} />
                        </div>
                        <p className="text-[11px] text-muted truncate">
                          {p.code ? `${p.code} · ` : ""}
                          {p.propertyType} · {operationLabel(p.operationType)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                      <div className="min-w-0">
                        <span className="text-sm font-bold text-foreground tabular-nums">{priceText}</span>
                        {p.hidePrice && <span className="ml-1 text-[10px] uppercase text-muted">(oculto)</span>}
                        <span className="block text-[11px]">
                          {p.isActive ? (
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">● Publicada en el sitio</span>
                          ) : (
                            <span className="text-muted">○ No publicada</span>
                          )}
                        </span>
                      </div>
                      <MobileDetailModal
                        title={title}
                        subtitle={`${p.code ? `Cód. ${p.code} · ` : ""}${p.propertyType}${p.city ? ` · ${p.city}` : ""}`}
                        badge={<EstadoPropiedadBadge estado={p.status} />}
                        triggerLabel="Detalle"
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Código" value={p.code ?? "—"} />
                          <DetailRow label="Operación" value={operationLabel(p.operationType)} />
                          <DetailRow
                            label="Precio"
                            value={`${priceText}${p.hidePrice ? " (oculto)" : ""}`}
                            highlight
                          />
                          <DetailRow label="Tipo" value={p.propertyType} />
                          <DetailRow label="Ciudad" value={p.city ?? "—"} />
                          <DetailRow label="Origen" value={ORIGEN_LABEL[p.origin]} />
                          <DetailRow label="Captador" value={captadorText} />
                          <DetailRow
                            label="Sitio público"
                            value={p.isActive ? "Publicada" : "No publicada"}
                          />
                        </div>
                        <Link
                          href={`/backoffice/propiedades/${p.id}`}
                          className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                        >
                          Abrir ficha completa
                        </Link>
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
                  <th>Código</th>
                  <th>Propiedad</th>
                  <th>Operación</th>
                  <th>Precio</th>
                  <th>Estado</th>
                  <th>Captador</th>
                  <th>Sitio</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="text-muted font-medium">{p.code ?? "—"}</td>
                    <td>
                      <Link href={`/backoffice/propiedades/${p.id}`} className="flex items-center gap-3 group">
                        {p.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- miniatura ya en tamaño final
                          <img src={propertyImageSrc(p.images[0], "miniatura")} alt="" className="h-10 w-14 flex-none rounded-lg object-cover border border-border/40" loading="lazy" />
                        ) : (
                          <span className="h-10 w-14 flex-none rounded-lg bg-background border border-border/40" />
                        )}
                        <span>
                          <span className="block font-semibold text-foreground group-hover:text-accent group-hover:underline">
                            {p.address ?? p.contentTitle ?? p.title}
                          </span>
                          <span className="text-xs text-muted">
                            {p.propertyType}
                            {p.city ? ` · ${p.city}` : ""} · {ORIGEN_LABEL[p.origin]}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="text-muted">{operationLabel(p.operationType)}</td>
                    <td className="whitespace-nowrap font-medium text-foreground">
                      {formatPrice({ ...p, hidePrice: false })}
                      {p.hidePrice && <span className="ml-1 text-[10px] uppercase text-muted">(oculto)</span>}
                    </td>
                    <td><EstadoPropiedadBadge estado={p.status} /></td>
                    <td className="text-muted">{p.captadorAgent ? `@${p.captadorAgent.username}` : "Inmobiliaria"}</td>
                    <td className="text-xs font-medium">
                      {p.isActive ? (
                        <span className="text-emerald-600 dark:text-emerald-400">Publicada</span>
                      ) : (
                        <span className="text-muted">No</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        />
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-surface px-4 py-3 text-sm shadow-xs">
          {page > 1 ? (
            <Link href={params(page - 1)} className="rounded-lg border border-border/60 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-background transition-colors">
              ← Anterior
            </Link>
          ) : (
            <span className="text-xs text-muted/50">← Anterior</span>
          )}
          <span className="text-xs font-medium text-muted">Página {page} de {totalPages}</span>
          {page < totalPages ? (
            <Link href={params(page + 1)} className="rounded-lg border border-border/60 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-background transition-colors">
              Siguiente →
            </Link>
          ) : (
            <span className="text-xs text-muted/50">Siguiente →</span>
          )}
        </div>
      )}
    </div>
  );
}
