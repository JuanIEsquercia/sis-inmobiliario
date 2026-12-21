import Image from "next/image";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { armarRendicion } from "@/lib/rendicion";
import { getLiquidacionesParaRendir, getOpcionesRendicion } from "@/lib/rendicion-datos";
import { AutoPrint } from "@/components/backoffice/AutoPrint";
import { PrintButton } from "@/components/backoffice/PrintButton";
import { ESTADOS, MESES, fmtMoney, leerFiltro, quienCobro, type ParamsRendicion } from "../filtro";

// Rendición para el PROPIETARIO (solo para él: lleva la comisión). Mismo
// estilo que el comprobante de liquidación. Vista previa: no queda
// guardada ni numerada (ver docs/plan-rendiciones.md, paso 3).

const fmtFecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" });

interface PageProps {
  searchParams: Promise<ParamsRendicion>;
}

export default async function ImprimirRendicionPage({ searchParams }: PageProps) {
  const profile = await requirePermission("administraciones.ver");
  const scope = await getContractGroupScope(profile);
  const filtro = leerFiltro(await searchParams);
  const [opciones, liquidaciones] = await Promise.all([
    getOpcionesRendicion(scope, filtro.groupId),
    filtro.groupId !== null || filtro.ownerIds.length > 0 ? getLiquidacionesParaRendir(scope, filtro) : Promise.resolve([]),
  ]);
  const r = armarRendicion(liquidaciones);
  const moneda = r.monedas.length === 1 ? r.monedas[0] : "";
  const m = (n: number) => `${moneda} ${fmtMoney(n)}`.trim();

  // A quién se le rinde: el nombre elegido ("Familia Sottile"), o los
  // titulares elegidos, o el grupo.
  const elegidos = opciones.titulares.filter((t) => filtro.ownerIds.includes(t.id));
  const grupo = opciones.grupos.find((g) => g.id === filtro.groupId);
  const destinatario =
    filtro.nombre || (elegidos.length > 0 ? elegidos.map((t) => `${t.firstName} ${t.lastName}`).join(" · ") : grupo?.name ?? "");

  return (
    <div
      className="mx-auto max-w-4xl bg-white p-8 sm:p-12 text-neutral-900 shadow-sm print:shadow-none print:p-0 print:max-w-full"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      <style dangerouslySetInnerHTML={{ __html: `@page { size: A4 portrait; margin: 14mm; } @media print { body { background: white !important; color: black !important; } }` }} />
      <AutoPrint />
      <div className="print:hidden mb-6 flex justify-end">
        <PrintButton />
      </div>

      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border-b border-neutral-200 pb-6">
        <div className="flex items-center gap-4">
          <Image src="/logo-light.png" alt="Garcia Propiedades" width={455} height={337} unoptimized priority className="h-14 w-auto" />
          <div>
            <h1 className="text-xl font-bold uppercase tracking-wider text-[#c52125]">Garcia Propiedades</h1>
            <p className="text-xs uppercase tracking-widest text-neutral-500 font-semibold mt-0.5">Rendición de cuentas al propietario</p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-light tracking-tight text-neutral-800">
            {MESES[filtro.month - 1]} {filtro.year}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Emitida el {fmtFecha.format(new Date())}</p>
        </div>
      </div>

      <p className="mb-6 text-sm">
        <span className="text-xs font-bold uppercase tracking-wider text-neutral-400 block mb-1">Propietario</span>
        <span className="text-base font-semibold text-neutral-800">{destinatario}</span>
      </p>

      {r.porTitular.map((g) => (
        <div key={g.titular} className="mb-6">
          {r.porTitular.length > 1 && (
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">Titular: {g.titular}</p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
            {g.filas.map((f) => (
              <div key={f.contractId} className="break-inside-avoid rounded-xl border border-neutral-200 p-4 text-xs">
                <div className="mb-2 flex items-start justify-between gap-3 border-b border-neutral-200 pb-2">
                  <div>
                    <span className="font-bold text-[#c52125]">{f.unidad}</span> {f.direccion}
                    <span className="block text-neutral-500">Inquilino: {f.inquilino}</span>
                  </div>
                  <span className="shrink-0 font-semibold text-neutral-700">{ESTADOS[f.estado]}</span>
                </div>
                {f.paymentId && !f.saldadaPreSistema ? (
                  <table className="w-full">
                    <tbody>
                      {f.items
                        .filter((i) => i.monto !== null && i.monto !== 0)
                        .map((i, n) => (
                          <tr key={n} className={i.monto! < 0 ? "text-[#c52125]" : "text-neutral-700"}>
                            <td className="py-0.5">
                              {i.concepto}
                              {i.monto! < 0 && " (descuento)"}
                            </td>
                            <td className="py-0.5 text-right tabular-nums">{fmtMoney(i.monto!)}</td>
                          </tr>
                        ))}
                      <tr className="border-t border-neutral-200 font-semibold text-neutral-800">
                        <td className="pt-1">Total liquidado</td>
                        <td className="pt-1 text-right tabular-nums">{fmtMoney(f.total)}</td>
                      </tr>
                      <tr className="text-neutral-700">
                        <td className="py-0.5">Cobrado por: {quienCobro(f)}</td>
                        <td className="py-0.5 text-right tabular-nums">{f.cobrado > 0 ? fmtMoney(f.cobrado) : "—"}</td>
                      </tr>
                      {f.saldoImpago > 0 && (
                        <tr className="text-neutral-700">
                          <td className="py-0.5">Saldo impago del inquilino</td>
                          <td className="py-0.5 text-right tabular-nums">{fmtMoney(f.saldoImpago)}</td>
                        </tr>
                      )}
                      {f.comision > 0 && (
                        <tr className="text-neutral-700">
                          <td className="py-0.5">
                            Comisión de administración ({f.feePercent}% sobre el alquiler)
                            {f.recibioPropietario > 0 && (f.comisionCobrada ? " — abonada" : " — a abonar a la inmobiliaria")}
                            {f.recibioPropietario === 0 && " — retenida"}
                          </td>
                          <td className="py-0.5 text-right tabular-nums">− {fmtMoney(f.comision)}</td>
                        </tr>
                      )}
                      {f.estado === "cobrado" && (
                        <tr className="border-t border-neutral-200 font-semibold text-neutral-800">
                          <td className="pt-1">Neto para el propietario</td>
                          <td className="pt-1 text-right tabular-nums">{fmtMoney(f.total - f.comision)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-neutral-500">
                    {f.saldadaPreSistema ? "Período cobrado antes de cargarse en el sistema." : "Sin liquidación cargada para este período."}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="mt-8 flex justify-end break-inside-avoid">
        <div className="w-full sm:w-96 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-sm">
          {[
            ["Total liquidado", r.totales.liquidado],
            ["Total cobrado", r.totales.cobrado],
            ["Saldo impago de inquilinos", r.totales.impago],
            ["Comisión de administración", r.totales.comision],
          ].map(([label, n]) => (
            <div key={label as string} className="flex justify-between py-1 text-neutral-700">
              <span>{label}</span>
              <span className="tabular-nums">{m(n as number)}</span>
            </div>
          ))}
          <div className="mt-2 border-t border-neutral-200 pt-3 flex justify-between items-center">
            <span className="font-bold text-neutral-800">
              {r.totales.resultado >= 0 ? "A transferirle" : "Comisión a abonar a la inmobiliaria"}
            </span>
            <span className="text-lg font-bold text-[#c52125] tabular-nums">{m(Math.abs(r.totales.resultado))}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
