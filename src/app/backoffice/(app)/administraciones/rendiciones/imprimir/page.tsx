import Image from "next/image";
import { requirePermission, getContractGroupScope } from "@/lib/auth";
import { armarRendicion, type FilaRendicion } from "@/lib/rendicion";
import { getLiquidacionesParaRendir, getOpcionesRendicion } from "@/lib/rendicion-datos";
import { BUSINESS } from "@/lib/seo";
import { AutoPrint } from "@/components/backoffice/AutoPrint";
import { PrintButton } from "@/components/backoffice/PrintButton";
import { MESES, fmtMoney, leerFiltro, type ParamsRendicion } from "../filtro";

// Rendición para el PROPIETARIO (solo para él: lleva la comisión).
// La liquidación de cada contrato, una debajo de la otra, tal como el
// propietario ya la conoce (conceptos, total y la comisión de ese
// contrato), y al final un solo número: el total a pagar a la
// inmobiliaria (o a transferirle, si la inmobiliaria cobró). No queda
// guardada ni numerada (ver docs/plan-rendiciones.md, "Más adelante").

const fmtFecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" });
const ROJO = "#c52125";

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

  // Cierre: comisiones − ya abonadas/retenidas − lo que la inmobiliaria
  // cobró y tiene que transferir = comisionACobrar − aGirar.
  const t = r.totales;
  const yaCubiertas = t.comision - t.comisionACobrar;
  const aPagar = t.comisionACobrar - t.aGirar;
  const variosTitulares = r.porTitular.length > 1;

  return (
    <div
      className="mx-auto max-w-3xl bg-white p-8 sm:p-10 text-neutral-900 shadow-sm print:shadow-none print:p-0 print:max-w-full"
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
          <p className="text-xl font-semibold">
            {MESES[filtro.month - 1]} {filtro.year}
          </p>
          <p className="text-[11px] text-neutral-500">Emitida el {fmtFecha.format(new Date())}</p>
        </div>
      </header>

      <section className="mt-5 mb-4">
        <p className="text-[11px] uppercase tracking-wider text-neutral-500">Propietario</p>
        <p className="text-base font-semibold">{destinatario}</p>
      </section>

      {r.filas.length === 0 && <p className="py-8 text-center text-sm text-neutral-500">No hay liquidaciones para este período.</p>}

      {r.porTitular.map((g) => (
        <section key={g.titular}>
          {variosTitulares && (
            <p className="mt-5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Titular: {g.titular}</p>
          )}
          {g.filas.map((f) => (
            <Liquidacion key={f.contractId} f={f} />
          ))}
        </section>
      ))}

      {r.filas.length > 0 && (
        <section className="mt-6 break-inside-avoid rounded-lg border-2 border-neutral-900 p-5">
          <div className="space-y-1 text-[12px] text-neutral-700">
            <Linea label="Comisiones de administración del período" valor={m(t.comision)} />
            {yaCubiertas > 0 && <Linea label="Ya abonadas o retenidas" valor={`− ${m(yaCubiertas)}`} />}
            {t.aGirar > 0 && <Linea label="Cobrado por la inmobiliaria, a transferirle" valor={`− ${m(t.aGirar)}`} />}
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-neutral-300 pt-3">
            <span className="text-sm font-semibold">
              {aPagar > 0 ? "Total a pagar a la inmobiliaria" : aPagar < 0 ? "Total a transferirle" : "Sin saldo pendiente"}
            </span>
            <span className="text-2xl font-semibold tabular-nums" style={{ color: ROJO }}>
              {m(Math.abs(aPagar))}
            </span>
          </div>
        </section>
      )}

      <footer className="mt-8 border-t border-neutral-200 pt-3 text-[10px] leading-relaxed text-neutral-500">
        La comisión de administración se calcula sobre el alquiler (no sobre expensas ni servicios) y se aplica a las
        liquidaciones cobradas en su totalidad.
      </footer>
    </div>
  );
}

function Linea({ label, valor, className = "" }: { label: string; valor: string; className?: string }) {
  return (
    <div className={`flex justify-between gap-4 ${className}`}>
      <span>{label}</span>
      <span className="shrink-0 tabular-nums">{valor}</span>
    </div>
  );
}

// La liquidación de un contrato, como la conoce el propietario.
function Liquidacion({ f }: { f: FilaRendicion }) {
  const conceptos = f.items.filter((i): i is typeof i & { monto: number } => i.monto !== null && i.monto !== 0);
  const cobroInmobiliaria = f.recibioInmobiliaria + f.sinRegistrar > 0;
  const estado =
    f.estado === "cobrado"
      ? f.recibioPropietario > 0 && cobroInmobiliaria
        ? "Cobrado (propietario e inmobiliaria)"
        : cobroInmobiliaria
          ? "Cobrado por la inmobiliaria"
          : "Cobrado por el propietario"
      : f.estado === "parcial"
        ? `Pago parcial · adeuda ${fmtMoney(f.saldoImpago)}`
        : f.estado === "impago"
          ? "Impago"
          : f.estado === "pre-sistema"
            ? "Cobrado antes del sistema"
            : "Sin liquidación cargada";
  const situacion = f.comisionCobrada ? "abonada" : f.comisionACobrar === 0 ? "retenida" : "a pagar";
  const muestraDetalle = f.paymentId !== null && !f.saldadaPreSistema;

  return (
    <div className="break-inside-avoid border-t border-neutral-300 py-3 text-[12px]">
      <div className="flex items-baseline justify-between gap-4">
        <p>
          <span className="font-semibold">{f.unidad}</span> · {f.direccion}
          <span className="text-neutral-500"> · {f.inquilino}</span>
        </p>
        <p className={`shrink-0 text-[11px] ${f.estado === "impago" || f.estado === "parcial" ? "font-semibold" : "text-neutral-500"}`}>
          {estado}
        </p>
      </div>

      {muestraDetalle && (
        <div className="mt-1.5 ml-4 space-y-0.5 text-neutral-700">
          {conceptos.map((i, n) => (
            <Linea key={n} label={i.concepto} valor={fmtMoney(i.monto)} />
          ))}
          <Linea
            label="Total de la liquidación"
            valor={fmtMoney(f.total)}
            className="border-t border-neutral-200 pt-0.5 font-semibold text-neutral-900"
          />
          {f.comision > 0 ? (
            <Linea
              label={`Comisión de administración (${f.feePercent}% s/ alquiler) · ${situacion}`}
              valor={fmtMoney(f.comision)}
            />
          ) : (
            (f.estado === "impago" || f.estado === "parcial") && (
              <p className="text-[11px] text-neutral-500">La comisión se aplica cuando se cobre la liquidación completa.</p>
            )
          )}
        </div>
      )}
    </div>
  );
}
