import Image from "next/image";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { armarRendicion } from "@/lib/rendicion";
import { getLiquidacionesParaRendir, getOpcionesRendicion } from "@/lib/rendicion-datos";
import { AutoPrint } from "@/components/backoffice/AutoPrint";
import { PrintButton } from "@/components/backoffice/PrintButton";
import { ESTADOS, MESES, fmtMoney, leerFiltro, type ParamsRendicion } from "../filtro";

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
    filtro.groupId !== null || filtro.ownerId !== null ? getLiquidacionesParaRendir(scope, filtro) : Promise.resolve([]),
  ]);
  const r = armarRendicion(liquidaciones);
  const moneda = r.monedas.length === 1 ? r.monedas[0] : "";
  const m = (n: number) => `${moneda} ${fmtMoney(n)}`.trim();

  const titular = opciones.titulares.find((t) => t.id === filtro.ownerId);
  const grupo = opciones.grupos.find((g) => g.id === filtro.groupId);
  const destinatario = titular ? `${titular.firstName} ${titular.lastName}` : grupo?.name ?? "";

  return (
    <div
      className="mx-auto max-w-4xl bg-white p-8 sm:p-12 text-neutral-900 shadow-sm print:shadow-none print:p-0 print:max-w-full"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      <style dangerouslySetInnerHTML={{ __html: `@page { size: A4 landscape; margin: 14mm; } @media print { body { background: white !important; color: black !important; } }` }} />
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
        <div key={g.titular} className="mb-6 break-inside-avoid">
          {r.porTitular.length > 1 && (
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">Titular: {g.titular}</p>
          )}
          <table className="w-full text-xs border border-neutral-200">
            <thead>
              <tr className="bg-neutral-100 text-left uppercase tracking-wider text-neutral-600">
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2">Inquilino</th>
                <th className="px-3 py-2">Estado</th>
                <th className="px-3 py-2 text-right">Liquidado</th>
                <th className="px-3 py-2 text-right">Cobrado</th>
                <th className="px-3 py-2">Cobró</th>
                <th className="px-3 py-2 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {g.filas.map((f) => (
                <tr key={f.contractId}>
                  <td className="px-3 py-2">
                    <span className="font-bold text-[#c52125]">{f.unidad}</span> {f.direccion}
                    {f.descuentos.length > 0 && (
                      <span className="block text-[10px] text-neutral-500">
                        Descuentos: {f.descuentos.map((d) => `${d.concepto} ${fmtMoney(d.monto)}`).join(", ")}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{f.inquilino}</td>
                  <td className="px-3 py-2">
                    {ESTADOS[f.estado]}
                    {f.saldoImpago > 0 && <span className="block text-[10px] text-neutral-500">Adeuda {fmtMoney(f.saldoImpago)}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{f.paymentId ? fmtMoney(f.total) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{f.cobrado > 0 ? fmtMoney(f.cobrado) : "—"}</td>
                  <td className="px-3 py-2">
                    {[f.recibioPropietario > 0 && "Usted", (f.recibioInmobiliaria > 0 || f.sinRegistrar > 0) && "Inmobiliaria"]
                      .filter(Boolean)
                      .join(" / ") || "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{f.comision > 0 ? `${fmtMoney(f.comision)} (${f.feePercent}%)` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
