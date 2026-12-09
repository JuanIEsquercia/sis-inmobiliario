import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { RutaNavegacion } from "@/components/backoffice/RutaNavegacion";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { getCarterasParaAlta, getConcepts, getContractById, getIndexTypes } from "@/lib/alquileres";
import { getAgents, getActiveCommissionScheme, toRepartoSchemeInfo } from "@/lib/caja";
import { GuarantorFields } from "@/components/backoffice/GuarantorFields";
import { ClientPicker } from "@/components/backoffice/ClientPicker";
import { UnitPicker } from "@/components/backoffice/UnitPicker";
import { DocumentosContratoFields } from "@/components/backoffice/DocumentosContratoFields";
import { AdministracionFields } from "@/components/backoffice/AdministracionFields";
import { ComisionAlquilerFields } from "@/components/backoffice/ComisionAlquilerFields";
import { AgentSelect } from "@/components/backoffice/AgentSelect";
import { DatePicker } from "@/components/backoffice/DatePicker";
import { ContractCreateForm } from "@/components/backoffice/ContractCreateForm";

interface PageProps {
  searchParams: Promise<{ renovarDe?: string }>;
}

export default async function NuevoContratoPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.crear");
  const scope = await getContractGroupScope(profile);
  const { renovarDe } = await searchParams;
  const sourceContractId = renovarDe ? Number(renovarDe) : null;

  const [concepts, indexTypes, agents, sourceContract] = await Promise.all([
    getConcepts(),
    getIndexTypes(),
    getAgents(),
    sourceContractId && Number.isFinite(sourceContractId) ? getContractById(sourceContractId, scope) : null,
  ]);
  const extraConcepts = concepts.filter((c) => !c.isSystem);
  const sinRestriccion = scope === "all";

  // Colocar un inquilino nuevo y renovarle el contrato a uno que ya
  // estaba son unidades de negocio distintas para la comisión — cada
  // una con su propio esquema de reparto (ver Caja > Esquema).
  const isRenewal = !!sourceContract;
  // Carteras y esquema dependen solo de si es renovación: se piden juntos.
  const [carteras, commissionScheme] = await Promise.all([
    // Una renovación hereda la cartera del contrato que renueva — no se
    // pregunta (ver resolverCarteraDelAlta en ../actions).
    sourceContract ? Promise.resolve([]) : getCarterasParaAlta(scope),
    getActiveCommissionScheme(isRenewal ? "RENOVACION" : "ALQUILER"),
  ]);

  return (
    <div className="max-w-6xl w-full mx-auto">
      <SeccionTabs ruta="/backoffice/administraciones/nuevo" />
      <RutaNavegacion
        migas={[
          { label: "Administraciones", href: "/backoffice/administraciones" },
          ...(sourceContract
            ? [{ label: `Contrato N° ${sourceContract.id}`, href: `/backoffice/administraciones/${sourceContract.id}` }]
            : []),
          { label: sourceContract ? "Renovar contrato" : "Nuevo contrato" },
        ]}
      />
      <h1 className={sourceContract ? "mb-1 text-xl font-semibold text-foreground" : "mb-6 text-xl font-semibold text-foreground"}>
        {sourceContract ? "Renovar contrato" : "Nuevo contrato"}
      </h1>
      {sourceContract && (
        <p className="mb-6 text-sm text-muted">
          A partir del contrato de {sourceContract.unit.address} — unidad, propietario, inquilino y garantes vienen
          precargados; cargá los términos nuevos (fechas, monto, duración).
        </p>
      )}

      <ContractCreateForm submitLabel={sourceContract ? "Crear contrato renovado" : "Crear contrato"}>
        {/* Ligado a sourceContract (ya cargado y validado contra el scope
            del usuario), no a sourceContractId crudo — si el contrato
            pedido en ?renovarDe= no existe o no es visible para quien
            está creando, esto queda vacío y el alta no se marca como
            renovación de nada. */}
        {sourceContract && <input type="hidden" name="renewedFromContractId" value={sourceContract.id} />}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-foreground">Unidad</legend>
          <UnitPicker initialSelected={sourceContract ? sourceContract.unit : null} />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-foreground">Propietario</legend>
          <ClientPicker namePrefix="owner" roleLabel="Propietario" initialSelected={sourceContract?.owner ?? null} />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-foreground">Inquilino</legend>
          <ClientPicker namePrefix="tenant" roleLabel="Inquilino" initialSelected={sourceContract?.tenant ?? null} />
        </fieldset>

        <div>
          <p className="mb-2 text-sm font-medium text-foreground">Garante(s)</p>
          <GuarantorFields initialGuarantors={sourceContract?.guarantors.map((g) => g.client) ?? []} />
        </div>

        <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <legend className="col-span-full mb-1 text-sm font-medium text-foreground">Contrato</legend>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="startDate" className="text-xs text-muted">
              Fecha de inicio*
            </label>
            <DatePicker id="startDate" name="startDate" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="durationMonths" className="text-xs text-muted">
              Duración (meses)*
            </label>
            <input id="durationMonths" name="durationMonths" type="number" min={1} required className="field" placeholder="12" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rentAmount" className="text-xs text-muted">
              Monto mensual*
            </label>
            <input id="rentAmount" name="rentAmount" type="number" step="0.01" required className="field" />
          </div>
          <select name="currency" defaultValue={sourceContract?.currency ?? "ARS"} className="field">
            <option value="ARS">ARS</option>
            <option value="USD">USD</option>
          </select>
        </fieldset>

        <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <legend className="col-span-full mb-1 text-sm font-medium text-foreground">
            Agentes <span className="font-normal text-muted">(quién colocó este alquiler — necesario para la liquidación al personal)</span>
          </legend>
          <AgentSelect
            agents={agents}
            name="vendedorAgentId"
            label="Agente vendedor"
            required={false}
            // A propósito sin default a quien está cargando el contrato:
            // asumir que quien lo carga es siempre el vendedor generó un
            // cruce real cuando el que carga también es el propietario de
            // la propiedad — se elige a mano en cada alta.
            defaultValue={sourceContract?.vendedorAgentId ?? undefined}
          />
          <AgentSelect
            agents={agents}
            name="captadorAgentId"
            label="Agente captador"
            required={false}
            defaultValue={sourceContract?.captadorAgentId ?? undefined}
          />
        </fieldset>

        {profile.permissions.includes("caja.comisiones.crear") && (
          <ComisionAlquilerFields
            scheme={commissionScheme && toRepartoSchemeInfo(commissionScheme)}
            isRenewal={isRenewal}
          />
        )}

        {/* Cartera: a qué grupo va el contrato si se administra. Siempre
            visible y editable: con un solo grupo viene preseleccionado (el
            caso común, un clic menos) pero se puede cambiar o dejar "Sin
            cartera"; con varios hay que elegir. Sin grupos no se muestra:
            igual lo vas a ver por haberlo cargado. */}
        {carteras.length > 0 && (
          <div className="flex flex-col gap-1.5 sm:max-w-sm">
            <label htmlFor="groupId" className="text-sm font-medium text-foreground">
              Cartera <span className="font-normal text-muted">(solo si se administra)</span>
            </label>
            <select
              id="groupId"
              name="groupId"
              defaultValue={carteras.length === 1 && !sinRestriccion ? String(carteras[0].id) : ""}
              className="field"
            >
              {/* "" = no eligió (con varias carteras el alta lo pide);
                  "none" = eligió a propósito no asignar ninguna. */}
              {carteras.length > 1 && !sinRestriccion && <option value="">Elegí la cartera</option>}
              {carteras.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              <option value={sinRestriccion ? "" : "none"}>Sin cartera</option>
            </select>
          </div>
        )}

        {/* Administración al final a propósito — es la excepción, no la
            regla: la mayoría de las cargas son solo la comisión de
            colocación de arriba, sin gestión continua del alquiler. */}
        <AdministracionFields
          defaultChecked={sourceContract ? sourceContract.isAdministered : false}
          defaultManagementFeePercent={sourceContract?.managementFeePercent?.toString()}
          defaultIndexationFrequencyMonths={sourceContract?.indexationFrequencyMonths ?? undefined}
          indexTypes={indexTypes}
          extraConcepts={extraConcepts}
          defaultCheckedConceptIds={
            sourceContract?.concepts.filter((c) => !c.concept.isSystem).map((c) => c.concept.id) ?? []
          }
          defaultPaymentAlias={sourceContract?.paymentAlias ?? ""}
          defaultPaymentCBU={sourceContract?.paymentCBU ?? ""}
          defaultPaymentDueDay={sourceContract?.paymentDueDay}
          defaultTenantPaysCommission={sourceContract?.tenantPaysCommission ?? false}
          defaultCommissionAlias={sourceContract?.commissionAlias ?? ""}
          defaultCommissionCBU={sourceContract?.commissionCBU ?? ""}
          defaultRenewalCommissionExpected={sourceContract?.renewalCommissionExpected}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="notes" className="text-sm font-medium text-foreground">
            Notas
          </label>
          <textarea id="notes" name="notes" rows={3} className="field" />
        </div>

        <DocumentosContratoFields />

        {/* El botón (deshabilitado mientras corre, para no duplicar el
            alta) y el aviso de error los pone ContractCreateForm. */}
      </ContractCreateForm>
    </div>
  );
}
