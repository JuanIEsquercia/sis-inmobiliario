import Link from "next/link";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { destinoVolver } from "@/lib/navegacion";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { getAgents } from "@/lib/caja";
import { ESTADOS, ESTADOS_NO_PUBLICABLES, ORIGEN_LABEL, getPropiedadById } from "@/lib/propiedades";
import { precioEnTexto, preciosEscritos } from "@/lib/descripcion";
import { EstadoComercialField } from "@/components/backoffice/EstadoComercialField";
import { formatDate, operationLabel } from "@/lib/format";
import { PropiedadResumen } from "@/components/backoffice/PropiedadResumen";
import { LlaveFields } from "@/components/backoffice/LlaveFields";
import { PropietarioPicker } from "@/components/backoffice/PropietarioPicker";
import { LlaveResumen } from "@/components/backoffice/LlaveResumen";
import { VisitasTabla } from "@/components/backoffice/VisitasTabla";
import { alcanceVisitas, getVisitasDe } from "@/lib/visitas";
import { actualizarLlave } from "../../visitas/actions";
import { MAX_FOTOS_POR_PROPIEDAD, propertyImageSrc } from "@/lib/property-images";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { AgentSelect } from "@/components/backoffice/AgentSelect";
import { SubmitButton } from "@/components/backoffice/SubmitButton";
import { EstadoPropiedadBadge } from "@/components/backoffice/EstadoPropiedadBadge";
import { PropiedadFotos } from "@/components/backoffice/PropiedadFotos";
import { EliminarPropiedadButton } from "@/components/backoffice/EliminarPropiedadButton";
import { PropiedadPublicacionFields } from "@/components/backoffice/PropiedadPublicacionFields";
import { actualizarDatosInternos, actualizarPublicacion, convertirAPropia, traerFotosDeAdinco } from "../actions";
import { FormWithFeedback } from "@/components/backoffice/FormWithFeedback";

// "Actualizar fotos desde Adinco" baja el archivo de Adinco y copia las fotos
// dentro de la acción: necesita más tiempo que el estándar.
export const maxDuration = 120;

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ desde?: string | string[] }>;
}

const boton = "rounded-lg bg-accent px-4 py-2 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer";
const botonSecundario = "rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:bg-surface cursor-pointer";

function Dato({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm text-foreground">{value}</dd>
    </div>
  );
}

export default async function PropiedadPage({ params, searchParams }: PageProps) {
  const profile = await requirePermission("propiedades.ver");
  const { id } = await params;
  const { desde } = await searchParams;
  const numericId = Number(id);
  if (!Number.isInteger(numericId)) notFound();

  const data = await getPropiedadById(numericId);
  if (!data) notFound();
  const { listing: p, historial } = data;

  const canEditar = profile.permissions.includes("propiedades.editar");
  const canPublicar = profile.permissions.includes("propiedades.publicar");
  const canHistorial = profile.permissions.includes("historial.ver");
  const esPropia = p.origin === "PROPIA";
  const canVisitas = profile.permissions.includes("visitas.pedir");
  const [agents, visitas] = await Promise.all([
    canEditar ? getAgents() : Promise.resolve([]),
    canVisitas ? getVisitasDe({ listingId: p.id }, alcanceVisitas(profile)) : Promise.resolve([]),
  ]);
  const titulo = p.contentTitle ?? p.title;

  // Mientras sea de Adinco se muestran solo las fotos con copia propia si
  // ya las tiene (como el sitio), si no las de Adinco.
  const conCopia = p.images.filter((i) => i.storagePath);
  const fotos = (conCopia.length > 0 ? conCopia : p.images).map((i) => ({
    id: i.id,
    src: propertyImageSrc(i, "tarjeta"),
    propia: Boolean(i.storagePath),
  }));

  return (
    <div className="max-w-6xl w-full mx-auto">
      <RutaNavegacion
        migas={[
          { label: "Propiedades", href: "/backoffice/propiedades" },
          { label: `Código ${p.code ?? "—"}` },
        ]}
        volver={destinoVolver(desde, { href: "/backoffice/propiedades", label: "Propiedades" })}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{p.address ?? titulo}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="font-semibold text-foreground">Código {p.code ?? "—"}</span>
            <EstadoPropiedadBadge estado={p.status} />
            <span>· {operationLabel(p.operationType)} · {p.propertyType}</span>
            <span>· Origen: {ORIGEN_LABEL[p.origin]}</span>
            <span>· {p.isActive ? <span className="text-emerald-600">Publicada en el sitio</span> : "No publicada"}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canVisitas && p.keyLocation && (
            <Link href={`/backoffice/visitas/nueva?propiedad=${p.id}`} className={boton}>
              Pedir llave para visita
            </Link>
          )}
          {p.isActive && p.code && (
            <Link href={`/propiedades/${p.code}`} target="_blank" className={botonSecundario}>
              Ver en el sitio ↗
            </Link>
          )}
        </div>
      </div>

      {!esPropia && (
        <p className="mt-4 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">
          Esta ficha viene de Adinco: precio, descripción, fotos y publicación se siguen editando en Adinco hasta el corte
          (el sync de cada día los actualiza). Acá se cargan los datos internos.
        </p>
      )}
      {esPropia && (
        <p className="mt-4 text-xs text-muted">
          La publicación sigue al estado comercial: Disponible o Reservada se ve en el sitio; Vendida, Alquilada o
          Suspendida no. Para sacarla del sitio sin venderla ni alquilarla, pasala a Suspendida.
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold text-foreground">Imágenes</h2>
          <PropiedadFotos listingId={p.id} fotos={fotos} editable={esPropia && canEditar} maximo={MAX_FOTOS_POR_PROPIEDAD} />
          {/* Ficha propia que vino de Adinco (conserva el id del aviso): los
              cambios de fotos en Adinco ya no los trae el sync. */}
          {esPropia && canEditar && !p.externalId.startsWith("propia-") && (
            <div className="mt-3 rounded-lg border border-border p-3">
              <p className="mb-2 text-xs text-muted">
                ¿Se cargaron o se cambiaron fotos en Adinco? Esto deja las fotos de la ficha iguales a las del aviso de
                Adinco: suma las nuevas y quita las que Adinco ya no tiene. Las fotos subidas acá a mano se conservan y no se
                toca ningún otro dato.
              </p>
              <FormWithFeedback
                action={traerFotosDeAdinco.bind(null, p.id)}
                submitLabel="Actualizar fotos desde Adinco"
                pendingLabel="Actualizando fotos... (puede tardar hasta un minuto)"
              >
                <></>
              </FormWithFeedback>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border p-4">
          <h2 className="mb-3 text-base font-semibold text-foreground">Datos internos</h2>
          {canEditar ? (
            <ActionForm action={actualizarDatosInternos.bind(null, p.id)} mensajeExito="Datos guardados" className="flex flex-col gap-3">
              <EstadoComercialField
                estados={ESTADOS}
                noPublicables={ESTADOS_NO_PUBLICABLES}
                estadoActual={p.status}
                precioActual={precioEnTexto(p)}
                monedaActual={p.priceCurrency}
                esPropia={esPropia}
                descripcionConMontos={preciosEscritos(p.description ?? "").map((m) => m.texto)}
              />
              <AgentSelect
                agents={agents}
                name="captadorAgentId"
                label="Captador"
                required={false}
                defaultValue={p.captadorAgentId ?? undefined}
              />
              <PropietarioPicker initial={p.ownerClient} />
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-muted">Notas internas</span>
                <textarea name="internalNotes" rows={3} defaultValue={p.internalNotes ?? ""} className="field" />
              </label>
              <p className="text-xs text-muted">Vendida, alquilada o suspendida la saca del sitio al guardar.</p>
              <div>
                <SubmitButton className={boton}>Guardar</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <dl className="flex flex-col gap-2">
              <Dato label="Captador" value={p.captadorAgent ? `@${p.captadorAgent.username}` : "Inmobiliaria"} />
              <Dato
                label="Propietario"
                value={p.ownerClient ? `${p.ownerClient.firstName} ${p.ownerClient.lastName}${p.ownerClient.phone ? ` · ${p.ownerClient.phone}` : ""}` : null}
              />
              <Dato label="Notas internas" value={p.internalNotes} />
            </dl>
          )}
          <dl className="mt-4 flex flex-col gap-2 border-t border-border pt-3">
            <Dato label="Estado desde" value={formatDate(p.statusChangedAt)} />
            <Dato label="Cargada por" value={p.createdBy ? `@${p.createdBy.username}` : null} />
            <Dato label="Responsable en Adinco" value={p.sellerName} />
            <Dato label="Última actualización del aviso" value={formatDate(p.sourceUpdatedAt)} />
          </dl>
        </section>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold text-foreground">Publicación</h2>
        {esPropia && canEditar ? (
          <ActionForm action={actualizarPublicacion.bind(null, p.id)} mensajeExito="Publicación actualizada" className="flex flex-col gap-6">
            <PropiedadPublicacionFields d={p} />
            <div>
              <SubmitButton className={boton}>Guardar publicación</SubmitButton>
            </div>
          </ActionForm>
        ) : (
          <PropiedadResumen p={p} />
        )}
      </section>

      <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-border p-4">
          <h2 className="mb-3 text-base font-semibold text-foreground">Llave</h2>
          {canEditar ? (
            <ActionForm action={actualizarLlave.bind(null, p.id)} mensajeExito="Llave guardada" className="flex flex-col gap-3">
              <LlaveFields
                d={{
                  keyLocation: p.keyLocation,
                  keyNumber: p.keyNumber,
                  keySets: p.keySets,
                  keyNotes: p.keyNotes,
                  keyContactRelation: p.keyContactRelation,
                  keyContact: p.keyContact,
                }}
              />
              <div>
                <SubmitButton className={boton}>Guardar llave</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <LlaveResumen l={p} />
          )}
        </div>
        {canVisitas && (
          <div className="lg:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Visitas</h2>
              {!p.keyLocation && <span className="text-xs text-muted">Indicá dónde está la llave para poder pedirla.</span>}
            </div>
            <VisitasTabla visitas={visitas} sin={["propiedad"]} vacio="Todavía no tuvo visitas." />
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-1 text-base font-semibold text-foreground">Unidades y operaciones en el Historial</h2>
        <p className="mb-3 text-xs text-muted">
          Contratos, ventas y tasaciones de esta propiedad: las unidades vinculadas a la ficha (en un loteo o un desarrollo,
          una por lote o departamento) y las cargadas con su código (incluye &quot;GARC1-{p.code}&quot;).
        </p>
        {historial.length === 0 ? (
          <p className="text-sm text-muted">No hay operaciones cargadas con este código.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {historial.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                <span>
                  {canHistorial ? (
                    <Link href={`/backoffice/historial/${u.id}`} className="font-medium text-foreground hover:underline">
                      {u.address}
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">{u.address}</span>
                  )}
                  <span className="ml-2 text-muted">código cargado: {u.propertyCode}</span>
                </span>
                <span className="text-xs text-muted">
                  {u._count.contracts} contrato(s) · {u._count.sales} venta(s) · {u._count.appraisals} tasación(es)
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!esPropia && canEditar && canPublicar && (
        <details className="mt-8 rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium text-foreground">Pasar a ficha propia</summary>
          <p className="mt-2 text-xs text-muted">
            Desde ahí el sync de Adinco deja de actualizarla y se edita completa desde acá (datos, fotos y publicación). Es el
            paso del corte con Adinco. Las fotos sin copia propia se quitan de la ficha (siguen en el respaldo).
          </p>
          <ActionForm action={convertirAPropia.bind(null, p.id)} mensajeExito="Ahora es una ficha propia" className="mt-3">
            <SubmitButton className={botonSecundario}>Pasar a propia</SubmitButton>
          </ActionForm>
        </details>
      )}

      {/* Solo ADMIN (eliminarPropiedad lo vuelve a validar): para fichas
          cargadas por error, sin operaciones, visitas ni pedidos. */}
      {profile.role === "ADMIN" && (
        <details className="mt-8 rounded-lg border border-destructive/30 p-3 text-sm">
          <summary className="cursor-pointer font-medium text-destructive">Eliminar ficha</summary>
          <p className="mt-2 text-xs text-muted">
            Solo para fichas cargadas por error (duplicadas o de prueba). Se borra con sus fotos y no se puede deshacer. Si
            tiene operaciones, contratos, visitas o pedidos, no se puede: para sacarla del sitio, pasala a Suspendida.
          </p>
          <div className="mt-3">
            <EliminarPropiedadButton listingId={p.id} codigo={p.code} />
          </div>
        </details>
      )}
    </div>
  );
}
