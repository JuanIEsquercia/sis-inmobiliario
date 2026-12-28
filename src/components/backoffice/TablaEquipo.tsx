import Link from "next/link";
import { ResponsiveDataGrid } from "./ResponsiveDataGrid";
import { totalDeFila, type FilaEquipo, type PorMoneda } from "@/lib/metricas-equipo";

const BASE = "/backoffice/metricas/equipo";
const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
// Abreviado propio: el "compact" de es-AR mezcla "450 k" con "1,2 K".
function compacto(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`;
  if (a >= 1e4) return `${Math.round(v / 1e3).toLocaleString("es-AR")} mil`;
  return fmt(v);
}
const simbolo = (moneda: string) => (moneda === "ARS" ? "$" : moneda === "USD" ? "US$" : moneda);

type ClaveNumero = "liquidacionesEnviadas" | "cobros" | "pagosPropietario" | "actualizaciones" | "contratosCargados" | "documentos";

// Títulos cortos y agrupados: con los largos ("Liquidaciones enviadas")
// la tabla no entraba ni en una computadora.
const LIQUIDACIONES: { clave: ClaveNumero; titulo: string; ayuda: string }[] = [
  { clave: "liquidacionesEnviadas", titulo: "Enviadas", ayuda: "Liquidaciones que envió al inquilino" },
  { clave: "cobros", titulo: "Cobros", ayuda: "Cobros registrados (uno por liquidación cobrada)" },
];
const PAGOS_PROP = { clave: "pagosPropietario" as const, titulo: "Pagos prop.", ayuda: "Pagos al propietario registrados" };
const CONTRATOS: { clave: ClaveNumero; titulo: string; ayuda: string }[] = [
  { clave: "actualizaciones", titulo: "Actualiz.", ayuda: "Actualizaciones de alquiler aplicadas" },
  { clave: "contratosCargados", titulo: "Altas", ayuda: "Contratos que dio de alta" },
  { clave: "documentos", titulo: "Docs", ayuda: "Documentos de contrato subidos" },
];
const TODAS: ClaveNumero[] = [...LIQUIDACIONES.map((c) => c.clave), PAGOS_PROP.clave, ...CONTRATOS.map((c) => c.clave)];

// Monto abreviado ("$ 22,9 M"); el valor completo queda en el title.
function Monto({ m }: { m: PorMoneda }) {
  const filas = Object.entries(m).filter(([, v]) => v !== 0).sort();
  if (filas.length === 0) return <span className="text-muted/50">—</span>;
  return (
    <>
      {filas.map(([c, v]) => (
        <span key={c} className="block whitespace-nowrap tabular-nums" title={`${c} ${fmt(v)}`}>
          {simbolo(c)} {compacto(v)}
        </span>
      ))}
    </>
  );
}

function Numero({ n }: { n: number }) {
  return n === 0 ? <span className="text-muted/50">—</span> : <span className="font-semibold text-foreground">{fmt(n)}</span>;
}

function Nombre({ f, qs }: { f: FilaEquipo; qs: string }) {
  return (
    <>
      {f.profileId ? (
        <Link href={`${BASE}/${f.profileId}?${qs}`} className="font-semibold text-accent hover:underline">
          {f.nombre}
        </Link>
      ) : (
        <span className="font-semibold text-muted">{f.nombre}</span>
      )}
      {!f.activo && <span className="ml-1.5 text-[10px] font-bold uppercase text-muted">Inactivo</span>}
    </>
  );
}

function Mini({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <span className="text-sm">{children}</span>
    </div>
  );
}

// Tabla de Métricas → Equipo (tarjetas en pantallas angostas).
export function TablaEquipo({ filas: todas, qs, etiqueta }: { filas: FilaEquipo[]; qs: string; etiqueta: string }) {
  const hayAlgo = todas.some((f) => totalDeFila(f) > 0);
  const total = Object.fromEntries(TODAS.map((k) => [k, todas.reduce((s, f) => s + f[k], 0)])) as Record<ClaveNumero, number>;
  const totalMonto: PorMoneda = {};
  for (const f of todas) for (const [c, v] of Object.entries(f.montoCobrado)) totalMonto[c] = (totalMonto[c] ?? 0) + v;
  const grupo = "border-l border-border/50";

  return (
      <ResponsiveDataGrid
        isEmpty={!hayAlgo}
        emptyMessage={`No hay actividad registrada en ${etiqueta.toLowerCase()}.`}
        breakpoint="xl"
        mobileCards={
          <>
            {todas.map((f) => (
              <div key={f.profileId ?? "sin-dato"} className="rounded-2xl border border-border/60 bg-surface p-4 shadow-xs space-y-3">
                <div className="text-sm">
                  <Nombre f={f} qs={qs} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-accent">Liquidaciones</p>
                  <div className="grid grid-cols-4 gap-2">
                    <Mini label="Enviadas"><Numero n={f.liquidacionesEnviadas} /></Mini>
                    <Mini label="Cobros"><Numero n={f.cobros} /></Mini>
                    <Mini label="Cobrado"><Monto m={f.montoCobrado} /></Mini>
                    <Mini label="Pagos prop."><Numero n={f.pagosPropietario} /></Mini>
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-accent">Contratos</p>
                  <div className="grid grid-cols-4 gap-2">
                    <Mini label="Actualiz."><Numero n={f.actualizaciones} /></Mini>
                    <Mini label="Altas"><Numero n={f.contratosCargados} /></Mini>
                    <Mini label="Docs"><Numero n={f.documentos} /></Mini>
                  </div>
                </div>
              </div>
            ))}
          </>
        }
        table={
          <table className="bo-table [&_td]:px-3 [&_td]:py-2.5 [&_th]:px-3 [&_th]:py-2">
            <thead>
              <tr>
                <th rowSpan={2} className="align-bottom">
                  Usuario
                </th>
                <th colSpan={4} className={`text-center text-accent ${grupo}`}>
                  Liquidaciones
                </th>
                <th colSpan={3} className={`text-center text-accent ${grupo}`}>
                  Contratos
                </th>
              </tr>
              <tr>
                {LIQUIDACIONES.map((c, i) => (
                  <th key={c.clave} className={`text-right ${i === 0 ? grupo : ""}`} title={c.ayuda}>
                    {c.titulo}
                  </th>
                ))}
                <th className="text-right" title="Suma de los cobros registrados">
                  Cobrado
                </th>
                <th className="text-right" title={PAGOS_PROP.ayuda}>
                  {PAGOS_PROP.titulo}
                </th>
                {CONTRATOS.map((c, i) => (
                  <th key={c.clave} className={`text-right ${i === 0 ? grupo : ""}`} title={c.ayuda}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {todas.map((f) => (
                <tr key={f.profileId ?? "sin-dato"} className={f.profileId ? "" : "bg-background/40"}>
                  <td>
                    <Nombre f={f} qs={qs} />
                  </td>
                  <td className={`text-right ${grupo}`}>
                    <Numero n={f.liquidacionesEnviadas} />
                  </td>
                  <td className="text-right">
                    <Numero n={f.cobros} />
                  </td>
                  <td className="text-right text-foreground">
                    <Monto m={f.montoCobrado} />
                  </td>
                  <td className="text-right">
                    <Numero n={f.pagosPropietario} />
                  </td>
                  <td className={`text-right ${grupo}`}>
                    <Numero n={f.actualizaciones} />
                  </td>
                  <td className="text-right">
                    <Numero n={f.contratosCargados} />
                  </td>
                  <td className="text-right">
                    <Numero n={f.documentos} />
                  </td>
                </tr>
              ))}
              <tr className="bg-background/60 font-bold">
                <td className="text-foreground">Total</td>
                <td className={`text-right text-foreground ${grupo}`}>{fmt(total.liquidacionesEnviadas)}</td>
                <td className="text-right text-foreground">{fmt(total.cobros)}</td>
                <td className="text-right text-foreground">
                  <Monto m={totalMonto} />
                </td>
                <td className="text-right text-foreground">{fmt(total.pagosPropietario)}</td>
                <td className={`text-right text-foreground ${grupo}`}>{fmt(total.actualizaciones)}</td>
                <td className="text-right text-foreground">{fmt(total.contratosCargados)}</td>
                <td className="text-right text-foreground">{fmt(total.documentos)}</td>
              </tr>
            </tbody>
          </table>
        }
      />
  );
}
