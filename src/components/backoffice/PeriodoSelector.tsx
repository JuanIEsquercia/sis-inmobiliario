import Link from "next/link";
import { CustomMonthPicker } from "./CustomMonthPicker";
import { paramsDePeriodo, type Periodo, type VistaPeriodo } from "@/lib/periodo-caja";

type Extra = Record<string, string | undefined>;

export function hrefPeriodo(basePath: string, p: Pick<Periodo, "vista" | "anio" | "mes" | "semestre">, extra?: Extra) {
  return `${basePath}?${paramsDePeriodo(p, extra)}`;
}

// A dónde lleva cada pestaña desde el período actual: el mes de hoy si
// cae dentro del período mirado; si no, el primero del período.
function hrefVista(basePath: string, v: VistaPeriodo, p: Periodo, ahora: Date, extra?: Extra) {
  const mesHoy = ahora.getUTCMonth() + 1;
  const hoyAdentro = ahora.getUTCFullYear() === p.anio && p.meses.some((m) => m.mes === mesHoy);
  const mes = hoyAdentro ? mesHoy : p.mes;
  const semestre: 1 | 2 = p.vista === "semestral" ? p.semestre : mes > 6 ? 2 : 1;
  return hrefPeriodo(basePath, { vista: v, anio: p.anio, mes, semestre }, extra);
}

function hrefCorrido(basePath: string, p: Periodo, paso: -1 | 1, extra?: Extra) {
  if (p.vista === "anual") return hrefPeriodo(basePath, { ...p, anio: p.anio + paso }, extra);
  if (p.vista === "semestral") {
    const indice = p.anio * 2 + (p.semestre - 1) + paso;
    return hrefPeriodo(basePath, { ...p, anio: Math.floor(indice / 2), semestre: ((indice % 2) + 1) as 1 | 2 }, extra);
  }
  const indice = p.anio * 12 + (p.mes - 1) + paso;
  return hrefPeriodo(basePath, { ...p, anio: Math.floor(indice / 12), mes: (indice % 12) + 1 }, extra);
}

function Flecha({ href, label, dir }: { href: string; label: string; dir: "izq" | "der" }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="flex h-8 w-8 items-center justify-center rounded-xl border border-border/60 text-muted transition-colors hover:bg-accent-soft/40 hover:text-accent"
    >
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.3">
        <path strokeLinecap="round" strokeLinejoin="round" d={dir === "izq" ? "M15 19l-7-7 7-7" : "M9 5l7 7-7 7"} />
      </svg>
    </Link>
  );
}

// Mes / Semestre / Año, con flechas para pasar de período y, en Mes, el
// calendario de meses. `extra` son otros parámetros de la página que se
// conservan al cambiar de período (Egresos: la categoría).
export function PeriodoSelector({ periodo, basePath, extra }: { periodo: Periodo; basePath: string; extra?: Extra }) {
  const ahora = new Date();
  const paramsPicker = Object.fromEntries(Object.entries(extra ?? {}).filter((e): e is [string, string] => !!e[1]));
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1 rounded-xl border border-border/60 bg-background/50 p-1">
        {(["mensual", "semestral", "anual"] as const).map((v) => (
          <Link
            key={v}
            href={hrefVista(basePath, v, periodo, ahora, extra)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-all ${
              periodo.vista === v ? "bg-accent text-accent-foreground shadow-sm" : "text-muted hover:text-foreground"
            }`}
          >
            {v === "mensual" ? "Mes" : v === "semestral" ? "Semestre" : "Año"}
          </Link>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Flecha href={hrefCorrido(basePath, periodo, -1, extra)} label="Período anterior" dir="izq" />
        {periodo.vista === "mensual" ? (
          <CustomMonthPicker
            month={periodo.mes}
            year={periodo.anio}
            basePath={basePath}
            params={Object.keys(paramsPicker).length > 0 ? paramsPicker : undefined}
          />
        ) : (
          <span className="min-w-36 text-center text-sm font-extrabold text-foreground tracking-tight">{periodo.etiqueta}</span>
        )}
        <Flecha href={hrefCorrido(basePath, periodo, 1, extra)} label="Período siguiente" dir="der" />
      </div>
    </div>
  );
}
