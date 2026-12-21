import Link from "next/link";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { armarRendicion, type FilaRendicion, type TotalesRendicion } from "@/lib/rendicion";
import { getLiquidacionesParaRendir, getOpcionesRendicion } from "@/lib/rendicion-datos";
import { conDesde } from "@/lib/navegacion";
import { TitularesPicker } from "@/components/backoffice/TitularesPicker";
import { ESTADOS, MESES, fmtMoney, leerFiltro, queryDe, type ParamsRendicion } from "./filtro";

// Rendición de cuentas al propietario — VISTA PREVIA: se calcula en el
// momento con las liquidaciones del período y no se guarda. Hasta que
// exista la ficha "Rendir a" (docs/plan-rendiciones.md) se rinde por
// grupo de contratos y/o por uno o más titulares juntos.

const ESTA_PANTALLA = "/backoffice/administraciones/rendiciones";

interface PageProps {
  searchParams: Promise<ParamsRendicion>;
}

export default async function RendicionesPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.ver");
  const scope = await getContractGroupScope(profile);
  const filtro = leerFiltro(await searchParams);
  const elegido = filtro.groupId !== null || filtro.ownerIds.length > 0;

  const [opciones, liquidaciones] = await Promise.all([
    getOpcionesRendicion(scope, filtro.groupId),
    elegido ? getLiquidacionesParaRendir(scope, filtro) : Promise.resolve([]),
  ]);
  const rendicion = armarRendicion(liquidaciones);
  const moneda = rendicion.monedas.length === 1 ? rendicion.monedas[0] : "";
  const periodo = `${MESES[filtro.month - 1]} ${filtro.year}`;

  return (
    <div className="space-y-6">
      <div>
        <SeccionTabs ruta={ESTA_PANTALLA} />
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Rendición de cuentas</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">
          Lo que pasó en el mes con los alquileres de un propietario: qué se cobró, a quién entró, la comisión y el
          saldo. Vista previa: se calcula con los datos actuales y todavía no se guarda.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface/30 p-4">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Período
          <input type="month" name="mes" defaultValue={filtro.mesValue} className="field" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Grupo
          <select name="grupo" defaultValue={filtro.groupId ?? ""} className="field">
            <option value="">Todos mis grupos</option>
            {opciones.grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <TitularesPicker
          key={`${filtro.groupId}-${filtro.ownerIds.join(",")}`}
          titulares={opciones.titulares}
          elegidos={filtro.ownerIds}
        />
        <label className="flex flex-col gap-1 text-xs text-muted">
          Nombre en la rendición (opcional)
          <input name="nombre" defaultValue={filtro.nombre} placeholder="Ej.: Familia Sottile" className="field" />
        </label>
        <button type="submit" className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold hover:bg-surface/60">
          Ver rendición
        </button>
      </form>

      {!elegido ? (
        <p className="text-sm text-muted">
          Elegí un grupo o uno o más titulares para armar la rendición. Si cambiás de grupo, tocá &quot;Ver rendición&quot;
          para actualizar la lista de titulares.
        </p>
      ) : rendicion.filas.length === 0 ? (
        <p className="text-sm text-muted">No hay contratos administrados con liquidación en {periodo} para ese filtro.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted">
              {periodo} · {rendicion.filas.length} contrato(s)
              {rendicion.monedas.length > 1 && " · varias monedas: los totales no se suman entre monedas"}
            </h2>
            <Link
              href={`${ESTA_PANTALLA}/imprimir?${queryDe(filtro)}`}
              target="_blank"
              className="rounded-lg border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent/20"
            >
              PDF para el propietario
            </Link>
          </div>

          <Totales totales={rendicion.totales} moneda={moneda} />

          {rendicion.porTitular.map((grupo) => (
            <section key={grupo.titular} className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                Titular: {grupo.titular}{" "}
                <span className="font-normal text-muted">· {grupo.filas.length} contrato(s)</span>
              </h3>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="bo-table w-full text-xs">
                  <thead>
                    <tr>
                      <th className="text-left">Unidad / inquilino</th>
                      <th className="text-left">Estado</th>
                      <th className="text-right">Liquidado</th>
                      <th className="text-right">Cobrado</th>
                      <th className="text-left">A quién entró</th>
                      <th className="text-right">Comisión</th>
                      <th className="text-right">A girar</th>
                      <th className="text-right">Comisión a cobrar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.filas.map((f) => (
                      <Fila key={f.contractId} f={f} />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Totales({ totales, moneda }: { totales: TotalesRendicion; moneda: string }) {
  const m = (n: number) => `${moneda} ${fmtMoney(n)}`.trim();
  const tarjetas: [string, string][] = [
    ["Liquidado", m(totales.liquidado)],
    ["Cobrado", m(totales.cobrado)],
    ["Impago", m(totales.impago)],
    ["Comisión de administración", m(totales.comision)],
    ["A girar al propietario", m(totales.aGirar)],
    ["Comisión a cobrarle", m(totales.comisionACobrar)],
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {tarjetas.map(([label, valor]) => (
          <div key={label} className="rounded-2xl border border-border/60 bg-surface px-4 py-3 shadow-xs">
            <span className="block text-[11px] font-medium text-muted">{label}</span>
            <span className="mt-0.5 block text-base font-bold text-foreground tabular-nums">{valor}</span>
          </div>
        ))}
      </div>
      <p className="rounded-xl border border-accent/25 bg-accent-soft/50 px-4 py-3 text-sm font-semibold text-foreground">
        {totales.resultado > 0
          ? `Resultado: le giramos ${m(totales.resultado)}.`
          : totales.resultado < 0
            ? `Resultado: el propietario nos debe ${m(-totales.resultado)} de comisión.`
            : "Resultado: no hay saldo entre el propietario y la inmobiliaria."}
      </p>
    </div>
  );
}

function Fila({ f }: { f: FilaRendicion }) {
  const entro = [
    f.recibioPropietario > 0 && `Propietario ${fmtMoney(f.recibioPropietario)}`,
    f.recibioInmobiliaria > 0 && `Inmobiliaria ${fmtMoney(f.recibioInmobiliaria)}`,
    f.sinRegistrar > 0 && `Sin registrar ${fmtMoney(f.sinRegistrar)}`,
  ].filter(Boolean);
  const enlace = f.paymentId
    ? conDesde(`/backoffice/administraciones/${f.contractId}/liquidaciones/${f.paymentId}`, "/backoffice/administraciones/rendiciones")
    : conDesde(`/backoffice/administraciones/${f.contractId}`, "/backoffice/administraciones/rendiciones");
  return (
    <tr>
      <td>
        <Link href={enlace} className="font-semibold text-accent hover:underline">
          {f.unidad}
        </Link>{" "}
        {f.direccion}
        <span className="block text-[11px] text-muted">Inquilino: {f.inquilino}</span>
        {f.items.length > 0 && (
          <span className="block text-[11px] text-muted">
            {f.items
              .filter((i) => i.monto !== null && i.monto !== 0)
              .map((i) => `${i.concepto} ${fmtMoney(i.monto!)}`)
              .join(" · ")}
          </span>
        )}
      </td>
      <td>
        {ESTADOS[f.estado]}
        {f.saldoImpago > 0 && <span className="block text-[11px] text-muted">Debe {fmtMoney(f.saldoImpago)}</span>}
      </td>
      <td className="text-right tabular-nums">{f.paymentId ? fmtMoney(f.total) : "—"}</td>
      <td className="text-right tabular-nums">{f.cobrado > 0 ? fmtMoney(f.cobrado) : "—"}</td>
      <td>{entro.length > 0 ? entro.join(" · ") : "—"}</td>
      <td className="text-right tabular-nums">
        {f.comision > 0 ? `${fmtMoney(f.comision)} (${f.feePercent}%)` : "—"}
      </td>
      <td className="text-right tabular-nums">
        {f.aGirar > 0 ? fmtMoney(f.aGirar) : f.giradoAlPropietario ? "Girado" : "—"}
      </td>
      <td className="text-right tabular-nums">
        {f.comisionACobrar > 0 ? fmtMoney(f.comisionACobrar) : f.comision > 0 && f.comisionCobrada ? "Cobrada" : "—"}
      </td>
    </tr>
  );
}
