import Image from "next/image";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { armarRendicion, type FilaRendicion, type TotalesRendicion } from "@/lib/rendicion";
import { getLiquidacionesParaRendir, getOpcionesRendicion } from "@/lib/rendicion-datos";
import { BUSINESS } from "@/lib/seo";
import { AutoPrint } from "@/components/backoffice/AutoPrint";
import { PrintButton } from "@/components/backoffice/PrintButton";
import { MESES, fmtMoney, leerFiltro, type ParamsRendicion } from "../filtro";

// Rendición para el PROPIETARIO (solo para él: lleva la comisión), con
// formato de estado de cuenta: tres números arriba, una tabla con un
// renglón por unidad (el detalle de conceptos en gris debajo), lo
// pendiente aparte y el cierre. Blanco y negro; el rojo de la marca solo
// en el resultado. Vista previa: no queda guardada ni numerada (ver
// docs/plan-rendiciones.md, paso 3).

const fmtFecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" });
const ROJO = "#c52125";

interface PageProps {
  searchParams: Promise<ParamsRendicion>;
}

function quienCobroCorto(f: FilaRendicion): string {
  const partes = [
    f.recibioPropietario > 0 && "Propietario",
    (f.recibioInmobiliaria > 0 || f.sinRegistrar > 0) && "Inmobiliaria",
  ].filter(Boolean);
  return partes.join(" y ") || "—";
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

  const pendientes = r.filas.filter((f) => f.saldoImpago > 0);
  const variosTitulares = r.porTitular.length > 1;
  const t = r.totales;
  const resultadoLabel = t.resultado > 0 ? "A transferirle" : t.resultado < 0 ? "A abonar a la inmobiliaria" : "Saldo";

  return (
    <div
      className="mx-auto max-w-4xl bg-white p-8 sm:p-10 text-neutral-900 shadow-sm print:shadow-none print:p-0 print:max-w-full"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `@page { size: A4 portrait; margin: 14mm; } @media print { body { background: white !important; color: black !important; } }`,
        }}
      />
      <AutoPrint />
      <div className="print:hidden mb-6 flex justify-end">
        <PrintButton />
      </div>

      {/* Encabezado */}
      <header className="flex items-start justify-between gap-6 border-b border-neutral-300 pb-5">
        <div className="flex items-center gap-3">
          <Image src="/logo-light.png" alt="Garcia Propiedades" width={455} height={337} unoptimized priority className="h-11 w-auto" />
          <div className="text-[11px] leading-tight text-neutral-500">
            <p className="font-semibold text-neutral-800">Garcia Propiedades</p>
            <p>
              {BUSINESS.streetAddress}, {BUSINESS.addressLocality}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-neutral-500">Rendición de cuentas</p>
          <p className="text-xl font-semibold text-neutral-900">
            {MESES[filtro.month - 1]} {filtro.year}
          </p>
          <p className="text-[11px] text-neutral-500">Emitida el {fmtFecha.format(new Date())}</p>
        </div>
      </header>

      <section className="mt-5">
        <p className="text-[11px] uppercase tracking-wider text-neutral-500">Propietario</p>
        <p className="text-base font-semibold">{destinatario}</p>
      </section>

      {/* Tres números */}
      <section className="mt-5 grid grid-cols-3 divide-x divide-neutral-200 border-y border-neutral-200">
        <Cifra label="Cobrado en el período" valor={m(t.cobrado)} />
        <Cifra label="Comisión de administración" valor={m(t.comision)} />
        <Cifra label={resultadoLabel} valor={m(Math.abs(t.resultado))} destacado />
      </section>

      {/* Detalle por unidad */}
      <table className="mt-6 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-neutral-800 text-left text-[10px] uppercase tracking-wider text-neutral-500">
            <th className="py-2 pr-2 font-semibold">Unidad</th>
            <th className="py-2 pr-2 font-semibold">Inquilino</th>
            <th className="py-2 pr-2 text-right font-semibold">Liquidado</th>
            <th className="py-2 pr-2 text-right font-semibold">Cobrado</th>
            <th className="py-2 pr-2 font-semibold">Cobró</th>
            <th className="py-2 pr-2 text-right font-semibold">Comisión</th>
            <th className="py-2 text-right font-semibold">Neto</th>
          </tr>
        </thead>
        {r.porTitular.map((g) => (
          <tbody key={g.titular}>
            {variosTitulares && (
              <tr>
                <td colSpan={7} className="pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                  Titular: {g.titular}
                </td>
              </tr>
            )}
            {g.filas.map((f) => (
              <FilaUnidad key={f.contractId} f={f} />
            ))}
            {variosTitulares && <FilaSubtotal filas={g.filas} totales={g.totales} />}
          </tbody>
        ))}
      </table>

      {/* Pendiente de cobro */}
      {pendientes.length > 0 && (
        <section className="mt-6 break-inside-avoid">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Pendiente de cobro al inquilino</p>
          <table className="w-full text-[11px]">
            <tbody>
              {pendientes.map((f) => (
                <tr key={f.contractId} className="border-b border-neutral-100">
                  <td className="py-1 pr-2">
                    {f.unidad} · {f.direccion}
                  </td>
                  <td className="py-1 pr-2 text-neutral-500">{f.inquilino}</td>
                  <td className="py-1 pr-2 text-neutral-500">{f.estado === "parcial" ? "Pago parcial" : "Impago"}</td>
                  <td className="py-1 text-right tabular-nums">{fmtMoney(f.saldoImpago)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Cierre */}
      <section className="mt-8 flex justify-end break-inside-avoid">
        <div className="w-full sm:w-80 text-[12px]">
          <Linea label="Total liquidado" valor={m(t.liquidado)} />
          <Linea label="Total cobrado" valor={m(t.cobrado)} />
          <Linea label="Comisión de administración" valor={`− ${m(t.comision)}`} />
          {t.comisionACobrar > 0 && <Linea label="Comisión aún no abonada" valor={m(t.comisionACobrar)} />}
          {t.aGirar > 0 && <Linea label="Cobrado por la inmobiliaria, a girar" valor={m(t.aGirar)} />}
          <div className="mt-2 flex items-baseline justify-between border-t-2 border-neutral-900 pt-2">
            <span className="font-semibold">{resultadoLabel}</span>
            <span className="text-lg font-semibold tabular-nums" style={{ color: ROJO }}>
              {m(Math.abs(t.resultado))}
            </span>
          </div>
        </div>
      </section>

      <footer className="mt-10 border-t border-neutral-200 pt-3 text-[10px] leading-relaxed text-neutral-500">
        La comisión de administración se calcula sobre el alquiler (no sobre expensas ni servicios) y corresponde a los
        períodos cobrados en su totalidad. &quot;Cobró&quot; indica a quién le pagó el inquilino. Consultas: {BUSINESS.telephone}.
      </footer>
    </div>
  );
}

function Cifra({ label, valor, destacado = false }: { label: string; valor: string; destacado?: boolean }) {
  return (
    <div className="px-4 py-3 first:pl-0">
      <p className="text-[10px] uppercase tracking-wider text-neutral-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums" style={destacado ? { color: ROJO } : undefined}>
        {valor}
      </p>
    </div>
  );
}

function Linea({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex justify-between py-0.5 text-neutral-700">
      <span>{label}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}

function FilaUnidad({ f }: { f: FilaRendicion }) {
  const conceptos = f.items.filter((i) => i.monto !== null && i.monto !== 0);
  const sinPlata = !f.paymentId || f.saldadaPreSistema;
  return (
    <>
      <tr className="break-inside-avoid">
        <td className="pt-2 pr-2 align-top">
          <span className="font-semibold">{f.unidad}</span>
          <span className="block text-neutral-500">{f.direccion}</span>
        </td>
        <td className="pt-2 pr-2 align-top">{f.inquilino}</td>
        <td className="pt-2 pr-2 text-right align-top tabular-nums">{sinPlata ? "—" : fmtMoney(f.total)}</td>
        <td className="pt-2 pr-2 text-right align-top tabular-nums">{f.cobrado > 0 ? fmtMoney(f.cobrado) : "—"}</td>
        <td className="pt-2 pr-2 align-top">{f.cobrado > 0 ? quienCobroCorto(f) : "—"}</td>
        <td className="pt-2 pr-2 text-right align-top tabular-nums">
          {f.comision > 0 ? (
            <>
              {fmtMoney(f.comision)}
              <span className="block text-neutral-500">{f.feePercent}%</span>
            </>
          ) : (
            "—"
          )}
        </td>
        <td className="pt-2 text-right align-top font-semibold tabular-nums">
          {f.estado === "cobrado" ? fmtMoney(f.total - f.comision) : "—"}
        </td>
      </tr>
      <tr className="border-b border-neutral-200">
        <td colSpan={7} className="pb-2 pt-0.5 text-[10px] text-neutral-500">
          {sinPlata
            ? f.saldadaPreSistema
              ? "Período cobrado antes de cargarse en el sistema."
              : "Sin liquidación cargada para este período."
            : conceptos.map((i, n) => (
                <span key={n} className={i.monto! < 0 ? "text-neutral-800" : undefined}>
                  {n > 0 && " · "}
                  {i.concepto} {i.monto! < 0 ? `−${fmtMoney(-i.monto!)} (descuento)` : fmtMoney(i.monto!)}
                </span>
              ))}
          {f.estado === "parcial" && ` · Pago parcial, adeuda ${fmtMoney(f.saldoImpago)}`}
          {f.estado === "impago" && " · Impago"}
        </td>
      </tr>
    </>
  );
}

function FilaSubtotal({ filas, totales }: { filas: FilaRendicion[]; totales: TotalesRendicion }) {
  // Mismo neto que cada renglón: solo lo cobrado completo, menos la comisión.
  const neto = filas.filter((f) => f.estado === "cobrado").reduce((s, f) => s + f.total - f.comision, 0);
  return (
    <tr className="text-[11px] font-semibold">
      <td colSpan={2} className="py-1.5 text-right text-neutral-500">
        Subtotal
      </td>
      <td className="py-1.5 pr-2 text-right tabular-nums">{fmtMoney(totales.liquidado)}</td>
      <td className="py-1.5 pr-2 text-right tabular-nums">{fmtMoney(totales.cobrado)}</td>
      <td />
      <td className="py-1.5 pr-2 text-right tabular-nums">{fmtMoney(totales.comision)}</td>
      <td className="py-1.5 text-right tabular-nums">{fmtMoney(neto)}</td>
    </tr>
  );
}
