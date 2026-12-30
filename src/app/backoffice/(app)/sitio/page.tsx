import Image from "next/image";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { ConfirmDeleteButton } from "@/components/backoffice/ConfirmDeleteButton";
import { requirePermission } from "@/lib/auth";
import { getAllPartnerLogos, getSyncState } from "@/lib/site";
import { FormWithFeedback } from "@/components/backoffice/FormWithFeedback";
import { formatDateTime } from "@/lib/format";
import { crearMarca, actualizarMarca, eliminarMarca, sincronizarFeed } from "./actions";

export const dynamic = "force-dynamic";

// Techo de las server actions de esta página: el botón "Sincronizar
// ahora" además copia las fotos nuevas a nuestro Storage (ver
// copiarFotosPendientes). Mismo valor que /api/sync.
export const maxDuration = 300;

export default async function SitioPage() {
  await requirePermission("sitio.gestionar");
  const [logos, sync] = await Promise.all([getAllPartnerLogos(), getSyncState()]);

  return (
    <div className="max-w-6xl w-full mx-auto space-y-8">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Sitio público</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">
          Sincronización del catálogo con Adinco y logos de marcas de la portada.
        </p>
      </div>

      <section className="rounded-2xl border border-border/60 bg-surface p-4 sm:p-6 shadow-xs">
        <h2 className="mb-1 text-sm font-bold uppercase tracking-wider text-foreground">Catálogo de propiedades</h2>
        <p className="mb-4 text-xs sm:text-sm text-muted leading-relaxed">
          Las propiedades se cargan y se editan en este sistema. Mientras termina la transición, el botón trae de Adinco
          solo las propiedades <strong>nuevas</strong> que se hayan cargado allá; los cambios hechos en Adinco a una
          propiedad que ya está acá no se aplican. No se sincroniza solo: únicamente cuando se aprieta el botón. Ojo: el
          botón trae lo que Adinco ya puso en su archivo, y Adinco lo regenera por su cuenta, no cuando se guarda un
          cambio. Si algo que cargaste en Adinco no aparece, volvé a probar más tarde.
        </p>

        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Última sincronización:</span>
          {sync.lastSyncedAt ? (
            <span className={`font-semibold ${sync.atrasado ? "text-destructive" : "text-foreground"}`}>
              {formatDateTime(sync.lastSyncedAt)}
            </span>
          ) : (
            <span className="font-semibold text-destructive">nunca</span>
          )}
          {sync.atrasado && (
            <span className="rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
              Atrasada
            </span>
          )}
        </div>
        {sync.feedLastModified && (
          <p className="-mt-2 mb-4 text-sm">
            <span className="text-muted">Archivo de Adinco que se trajo:</span>{" "}
            <span className="font-semibold text-foreground">{formatDateTime(sync.feedLastModified)}</span>
            <span className="ml-1 text-xs text-muted">
              (lo cargado en Adinco después de esa hora entra cuando Adinco regenere el archivo)
            </span>
          </p>
        )}

        <FormWithFeedback
          action={sincronizarFeed}
          submitLabel="Sincronizar ahora"
          pendingLabel="Sincronizando... (puede tardar hasta un minuto)"
          submitClassName="w-full sm:w-fit rounded-xl bg-accent px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent-strong cursor-pointer disabled:opacity-60 disabled:cursor-wait transition-colors"
        >
          <></>
        </FormWithFeedback>
      </section>

      <div className="space-y-4">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">Marcas de la portada</h2>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Logos de marcas y servicios que aparecen en el carrusel de confianza de la portada (Adinco, Argenprop, etc.).
            Solo se muestran las marcadas como activas, en el orden indicado.
          </p>
        </div>

        {logos.length === 0 ? (
          <p className="text-sm text-muted">Todavía no hay logos cargados.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {logos.map((logo) => (
              <div
                key={logo.id}
                className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
              >
                <div className="flex items-center justify-between sm:justify-start gap-3">
                  <div className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-background">
                    <Image src={logo.imageUrl} alt={logo.name} width={56} height={56} className="h-full w-full object-contain" unoptimized />
                  </div>
                  <div className="sm:hidden">
                    <ConfirmDeleteButton
                      mensajeExito="Marca eliminada"
                      action={eliminarMarca.bind(null, logo.id)}
                      title="¿Eliminar esta marca?"
                      description={`Se va a quitar el logo de "${logo.name}" del carrusel de portada.`}
                    />
                  </div>
                </div>

                <ActionForm
                  mensajeExito="Marca actualizada"
                  action={actualizarMarca.bind(null, logo.id)}
                  className="grid grid-cols-1 sm:flex sm:flex-1 sm:flex-wrap sm:items-end gap-3"
                >
                  <div className="flex flex-col gap-1 sm:min-w-[10rem] sm:flex-1">
                    <label className="text-xs text-muted">Nombre</label>
                    <input name="name" defaultValue={logo.name} required className="field text-sm" />
                  </div>
                  <div className="flex flex-col gap-1 sm:min-w-[12rem] sm:flex-1">
                    <label className="text-xs text-muted">Link (opcional)</label>
                    <input name="linkUrl" type="url" defaultValue={logo.linkUrl ?? ""} placeholder="https://..." className="field text-sm" />
                  </div>
                  <div className="flex items-end gap-3">
                    <div className="flex flex-col gap-1 w-24">
                      <label className="text-xs text-muted">Orden</label>
                      <input name="sortOrder" type="number" defaultValue={logo.sortOrder} className="field text-sm" />
                    </div>
                    <label className="flex items-center gap-1.5 pb-2.5 text-xs font-medium text-foreground cursor-pointer">
                      <input type="checkbox" name="isActive" defaultChecked={logo.isActive} className="h-4 w-4 accent-accent rounded" />
                      Activo
                    </label>
                    <button
                      type="submit"
                      className="ml-auto sm:ml-0 rounded-xl border border-border bg-background/70 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surface cursor-pointer transition-colors"
                    >
                      Guardar
                    </button>
                  </div>
                </ActionForm>

                <div className="hidden sm:block shrink-0">
                  <ConfirmDeleteButton
                    mensajeExito="Marca eliminada"
                    action={eliminarMarca.bind(null, logo.id)}
                    title="¿Eliminar esta marca?"
                    description={`Se va a quitar el logo de "${logo.name}" del carrusel de portada.`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <section className="rounded-2xl border border-dashed border-border/70 bg-surface/40 p-4 sm:p-5">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Agregar marca</h2>
        <ActionForm
          mensajeExito="Marca agregada"
          action={crearMarca}
          className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3"
        >
          <div className="flex flex-col gap-1.5 lg:flex-1 lg:min-w-[10rem]">
            <label htmlFor="name" className="text-xs text-muted font-medium">
              Nombre*
            </label>
            <input id="name" name="name" required className="field" placeholder="Adinco" />
          </div>
          <div className="flex flex-col gap-1.5 lg:flex-1 lg:min-w-[13rem]">
            <label htmlFor="linkUrl" className="text-xs text-muted font-medium">
              Link (opcional)
            </label>
            <input id="linkUrl" name="linkUrl" type="url" className="field" placeholder="https://..." />
          </div>
          <div className="flex flex-col gap-1.5 sm:w-28">
            <label htmlFor="sortOrder" className="text-xs text-muted font-medium">
              Orden
            </label>
            <input id="sortOrder" name="sortOrder" type="number" defaultValue={0} className="field" />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2 lg:flex-1 lg:min-w-[15rem]">
            <label htmlFor="file" className="text-xs text-muted font-medium">
              Imagen (PNG/JPG/WEBP/SVG, máx. 2MB)
            </label>
            <input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" required className="field" />
          </div>
          <button
            type="submit"
            className="h-10 w-full sm:w-fit rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent-strong cursor-pointer transition-colors"
          >
            Agregar
          </button>
        </ActionForm>
      </section>
    </div>
  );
}
