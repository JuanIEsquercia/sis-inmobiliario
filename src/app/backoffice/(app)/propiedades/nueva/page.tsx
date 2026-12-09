import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { requirePermission } from "@/lib/auth";
import { getAgents } from "@/lib/caja";
import { MAX_FOTOS_POR_PROPIEDAD } from "@/lib/property-images";
import { ESTADOS } from "@/lib/propiedades";
import { AgentSelect } from "@/components/backoffice/AgentSelect";
import { NuevaPropiedadForm } from "@/components/backoffice/NuevaPropiedadForm";
import { PropietarioPicker } from "@/components/backoffice/PropietarioPicker";
import { PropiedadPublicacionFields } from "@/components/backoffice/PropiedadPublicacionFields";

export default async function NuevaPropiedadPage() {
  const profile = await requirePermission("propiedades.editar");
  const agents = await getAgents();
  // Al darla de alta solo tienen sentido estos tres. Sin permiso para
  // publicar, solo Suspendida (se carga sin publicar).
  const puedePublicar = profile.permissions.includes("propiedades.publicar");
  const estadosAlta = ESTADOS.filter((e) =>
    puedePublicar ? ["DISPONIBLE", "RESERVADA", "SUSPENDIDA"].includes(e.value) : e.value === "SUSPENDIDA"
  );

  return (
    <div className="max-w-5xl w-full mx-auto">
      <RutaNavegacion
        migas={[
          { label: "Propiedades", href: "/backoffice/propiedades" },
          { label: "Nueva propiedad" },
        ]}
      />
      <h1 className="mb-1 text-xl font-semibold text-foreground">Nueva propiedad</h1>
      <p className="mb-6 text-sm text-muted">
        El código se asigna solo (el siguiente de la numeración). Disponible o Reservada se publica en el sitio al
        guardar; para cargarla sin publicar todavía, elegí Suspendida.
      </p>

      <NuevaPropiedadForm
        maximo={MAX_FOTOS_POR_PROPIEDAD}
        datosInternos={
          <fieldset className="rounded-xl border border-border p-4">
            <legend className="px-1 text-sm font-semibold text-foreground">Datos internos</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-muted">Estado comercial</span>
                <select name="status" defaultValue={estadosAlta[0].value} className="field">
                  {estadosAlta.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
                </select>
              </label>
              <AgentSelect agents={agents} name="captadorAgentId" label="Captador" required={false} />
              <div className="sm:col-span-2">
                <PropietarioPicker />
              </div>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs text-muted">Notas internas</span>
                <textarea name="internalNotes" rows={2} className="field" />
              </label>
            </div>
          </fieldset>
        }
      >
        <PropiedadPublicacionFields />
      </NuevaPropiedadForm>
    </div>
  );
}
