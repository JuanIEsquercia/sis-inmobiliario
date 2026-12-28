import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { requirePermission } from "@/lib/auth";
import { getEgresosDelPeriodo, getExpenseCategories } from "@/lib/caja";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";
import { DatePicker } from "@/components/backoffice/DatePicker";
import { CustomMonthPicker } from "@/components/backoffice/CustomMonthPicker";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { claveMes, paramsDePeriodo, resolverPeriodo, sumarPor, type Periodo, type VistaPeriodo } from "@/lib/periodo-caja";
import { crearCategoriaGasto, registrarGasto } from "../actions";

const fmtDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" });
const fmtMoney = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

const typeLabels: Record<string, string> = { FIJO: "Fijo", VARIABLE: "Variable" };
const methodLabels: Record<string, string> = { EFECTIVO: "Efectivo", TRANSFERENCIA: "Transferencia" };
const monthAbbr = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const BASE = "/backoffice/caja/egresos";

interface PageProps {
  searchParams: Promise<{ categoria?: string; vista?: string; mes?: string; anio?: string; semestre?: string }>;
}

type PorMoneda = Map<string, number>;

function sumar(...mapas: (PorMoneda | undefined)[]): PorMoneda {
  const out: PorMoneda = new Map();
  for (const m of mapas) for (const [c, v] of m ?? []) out.set(c, (out.get(c) ?? 0) + v);
  return out;
}

// Un monto por moneda, uno debajo del otro ("—" si no hay nada).
function Montos({ m, className = "" }: { m?: PorMoneda; className?: string }) {
  const filas = [...(m ?? new Map<string, number>()).entries()].filter(([, v]) => v !== 0).sort();
  if (filas.length === 0) return <span className="text-muted">—</span>;
  return (
    <>
      {filas.map(([c, v]) => (
        <span key={c} className={`block tabular-nums ${className}`}>
          {c} {fmtMoney(v)}
        </span>
      ))}
    </>
  );
}

function hrefPeriodo(p: Pick<Periodo, "vista" | "anio" | "mes" | "semestre">, categoria?: number) {
  return `${BASE}?${paramsDePeriodo(p, { categoria })}`;
}

// A dónde lleva cada pestaña desde el período actual: el mes de hoy si
// cae dentro del período mirado; si no, el primero del período.
function hrefVista(v: VistaPeriodo, p: Periodo, ahora: Date, categoria?: number) {
  const mesHoy = ahora.getUTCMonth() + 1;
  const hoyAdentro = ahora.getUTCFullYear() === p.anio && p.meses.some((m) => m.mes === mesHoy);
  const mes = hoyAdentro ? mesHoy : p.mes;
  const semestre: 1 | 2 = p.vista === "semestral" ? p.semestre : mes > 6 ? 2 : 1;
  return hrefPeriodo({ vista: v, anio: p.anio, mes, semestre }, categoria);
}

function hrefCorrido(p: Periodo, paso: -1 | 1, categoria?: number) {
  if (p.vista === "anual") return hrefPeriodo({ ...p, anio: p.anio + paso }, categoria);
  if (p.vista === "semestral") {
    const indice = p.anio * 2 + (p.semestre - 1) + paso;
    return hrefPeriodo({ ...p, anio: Math.floor(indice / 2), semestre: ((indice % 2) + 1) as 1 | 2 }, categoria);
  }
  const indice = p.anio * 12 + (p.mes - 1) + paso;
  return hrefPeriodo({ ...p, anio: Math.floor(indice / 12), mes: (indice % 12) + 1 }, categoria);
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

export default async function EgresosPage({ searchParams }: PageProps) {
  // Permiso propio, ya no alcanza con caja.ver: acá están los sueldos,
  // el alquiler de la oficina y los gastos fijos del negocio, que no es
  // información que necesite quien carga una venta. Mismo criterio que
  // el consolidado, que también salió de caja.ver.
  const profile = await requirePermission("caja.egresos.ver");
  const canCreate = profile.permissions.includes("caja.gastos.crear");
  // Los pagos a agentes son egreso real (el Consolidado los resta), pero
  // revelan cuánto cobra cada uno: se muestran a quien ya ve el resultado
  // del negocio.
  const verAgentes = profile.permissions.includes("caja.consolidado.ver");

  const sp = await searchParams;
  const ahora = new Date();
  const periodo = resolverPeriodo(sp, ahora);
  const categoryId = sp.categoria && /^\d+$/.test(sp.categoria) ? Number(sp.categoria) : undefined;

  const [categories, { expenses, agentPayments }] = await Promise.all([
    getExpenseCategories(),
    getEgresosDelPeriodo(periodo.desde, periodo.hasta, { categoryId, incluirAgentes: verAgentes }),
  ]);
  const categoriaActual = categories.find((c) => c.id === categoryId);
  const conAgentes = verAgentes && !categoryId;

  const gastos = sumarPor(expenses, () => "t", (e) => e.currency, (e) => Number(e.amount)).get("t");
  const agentes = sumarPor(agentPayments, () => "t", (p) => p.currency, (p) => Number(p.amount)).get("t");
  const total = sumar(gastos, agentes);

  const porCategoria = sumarPor(expenses, (e) => String(e.categoryId), (e) => e.currency, (e) => Number(e.amount));
  const filasCategoria = categories
    .filter((c) => porCategoria.has(String(c.id)))
    .map((c) => ({ categoria: c, montos: porCategoria.get(String(c.id))! }))
    .sort(
      (a, b) =>
        a.categoria.type.localeCompare(b.categoria.type) ||
        (b.montos.get("ARS") ?? 0) - (a.montos.get("ARS") ?? 0) ||
        a.categoria.name.localeCompare(b.categoria.name)
    );
  const fijos = sumar(...filasCategoria.filter((f) => f.categoria.type === "FIJO").map((f) => f.montos));
  const variables = sumar(...filasCategoria.filter((f) => f.categoria.type === "VARIABLE").map((f) => f.montos));

  const gastosPorMes = sumarPor(expenses, (e) => claveMes(e.occurredAt), (e) => e.currency, (e) => Number(e.amount));
  const agentesPorMes = sumarPor(agentPayments, (p) => claveMes(p.paidAt), (p) => p.currency, (p) => Number(p.amount));
  const filasMes = periodo.meses.map((m) => {
    const k = `${m.anio}-${m.mes}`;
    const g = gastosPorMes.get(k);
    const a = agentesPorMes.get(k);
    return { ...m, gastos: g, agentes: a, total: sumar(g, a) };
  });

  const monedas = [...total.keys()].sort();
  const hayAlgo = monedas.length > 0;

  return (
    <div className="space-y-6">
      <SeccionTabs ruta="/backoffice/caja/egresos" />

      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Egresos y Gastos</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed max-w-3xl">
          Cuánto gasta la agencia por mes, semestre o año, y en qué.
          {conAgentes && " El total incluye lo pagado a agentes, igual que el Consolidado."}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border/60 bg-surface p-1.5 shadow-xs w-full sm:w-fit">
        {(["mensual", "semestral", "anual"] as const).map((v) => (
          <Link
            key={v}
            href={hrefVista(v, periodo, ahora, categoryId)}
            className={`flex-1 sm:flex-none text-center rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all ${
              periodo.vista === v ? "bg-accent text-accent-foreground shadow-sm" : "text-muted hover:bg-background hover:text-foreground"
            }`}
          >
            {v === "mensual" ? "Mensual" : v === "semestral" ? "Semestral" : "Anual"}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Período:</span>
        <Flecha href={hrefCorrido(periodo, -1, categoryId)} label="Período anterior" dir="izq" />
        {periodo.vista === "mensual" ? (
          <CustomMonthPicker
            month={periodo.mes}
            year={periodo.anio}
            basePath={BASE}
            params={categoryId ? { categoria: String(categoryId) } : undefined}
          />
        ) : (
          <span className="text-base font-extrabold text-foreground tracking-tight">{periodo.etiqueta}</span>
        )}
        <Flecha href={hrefCorrido(periodo, 1, categoryId)} label="Período siguiente" dir="der" />
      </div>

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs font-semibold overflow-x-auto pb-1 no-scrollbar">
          <Link
            href={hrefPeriodo(periodo)}
            className={`shrink-0 rounded-xl border px-3.5 py-2 transition-all ${
              !categoryId
                ? "border-accent bg-accent text-accent-foreground shadow-xs"
                : "border-border/60 bg-surface text-muted hover:text-foreground"
            }`}
          >
            Todas las categorías
          </Link>
          {categories.map((c) => (
            <Link
              key={c.id}
              href={hrefPeriodo(periodo, c.id)}
              className={`shrink-0 rounded-xl border px-3.5 py-2 transition-all ${
                categoryId === c.id
                  ? "border-accent bg-accent text-accent-foreground shadow-xs"
                  : "border-border/60 bg-surface text-muted hover:text-foreground"
              }`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      )}

      {!hayAlgo ? (
        <div className="rounded-2xl border border-border/60 bg-surface p-10 text-center shadow-xs">
          <p className="text-sm text-muted">
            {categoriaActual
              ? `No hay gastos de ${categoriaActual.name} en ${periodo.etiqueta.toLowerCase()}.`
              : `No hay egresos cargados en ${periodo.etiqueta.toLowerCase()}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {monedas.map((moneda) => (
            <div key={moneda} className={`grid grid-cols-1 gap-3.5 ${conAgentes ? "sm:grid-cols-3" : "sm:grid-cols-1 sm:max-w-sm"}`}>
              <KpiStatCard
                title={categoriaActual ? `${categoriaActual.name} (${moneda})` : `Gastos (${moneda})`}
                value={fmtMoney(gastos?.get(moneda) ?? 0)}
                subtitle={periodo.etiqueta}
              />
              {conAgentes && (
                <>
                  <KpiStatCard title={`Pagos a agentes (${moneda})`} value={fmtMoney(agentes?.get(moneda) ?? 0)} subtitle={periodo.etiqueta} />
                  <KpiStatCard title={`Total egresos (${moneda})`} value={fmtMoney(total.get(moneda) ?? 0)} subtitle={periodo.etiqueta} />
                </>
              )}
            </div>
          ))}

          {!categoryId && filasCategoria.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">En qué se gastó — {periodo.etiqueta}</h2>
              <ResponsiveDataGrid
                breakpoint="md"
                mobileCards={
                  <>
                    {filasCategoria.map(({ categoria, montos }) => (
                      <Link
                        key={categoria.id}
                        href={hrefPeriodo(periodo, categoria.id)}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs hover:border-accent/40"
                      >
                        <div>
                          <p className="text-sm font-bold text-foreground">{categoria.name}</p>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{typeLabels[categoria.type]}</p>
                        </div>
                        <div className="text-right text-sm font-bold text-foreground">
                          <Montos m={montos} />
                        </div>
                      </Link>
                    ))}
                  </>
                }
                table={
                  <table className="bo-table">
                    <thead>
                      <tr>
                        <th>Categoría</th>
                        <th>Tipo</th>
                        <th className="text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasCategoria.map(({ categoria, montos }) => (
                        <tr key={categoria.id}>
                          <td>
                            <Link href={hrefPeriodo(periodo, categoria.id)} className="font-semibold text-accent hover:underline">
                              {categoria.name}
                            </Link>
                          </td>
                          <td className="text-muted">{typeLabels[categoria.type]}</td>
                          <td className="text-right text-foreground">
                            <Montos m={montos} />
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-background/60">
                        <td className="font-semibold text-foreground">Subtotal fijos</td>
                        <td />
                        <td className="text-right font-semibold text-foreground">
                          <Montos m={fijos} />
                        </td>
                      </tr>
                      <tr className="bg-background/60">
                        <td className="font-semibold text-foreground">Subtotal variables</td>
                        <td />
                        <td className="text-right font-semibold text-foreground">
                          <Montos m={variables} />
                        </td>
                      </tr>
                      {conAgentes && (
                        <tr className="bg-background/60">
                          <td className="font-semibold text-foreground">Pagos a agentes</td>
                          <td />
                          <td className="text-right font-semibold text-foreground">
                            <Montos m={agentes} />
                          </td>
                        </tr>
                      )}
                      <tr className="bg-background/60 font-bold">
                        <td className="text-foreground">Total egresos</td>
                        <td />
                        <td className="text-right text-foreground">
                          <Montos m={total} />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                }
              />
            </section>
          )}

          {periodo.vista !== "mensual" && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Mes a mes</h2>
              <ResponsiveDataGrid
                breakpoint="md"
                mobileCards={
                  <>
                    {filasMes.map((f) => (
                      <Link
                        key={`${f.anio}-${f.mes}`}
                        href={hrefPeriodo({ vista: "mensual", anio: f.anio, mes: f.mes, semestre: 1 }, categoryId)}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs hover:border-accent/40"
                      >
                        <span className="text-sm font-bold text-accent">
                          {monthAbbr[f.mes - 1]} {f.anio}
                        </span>
                        <div className="text-right text-sm font-bold text-foreground">
                          <Montos m={f.total} />
                        </div>
                      </Link>
                    ))}
                  </>
                }
                table={
                  <table className="bo-table">
                    <thead>
                      <tr>
                        <th>Mes</th>
                        <th className="text-right">{categoriaActual ? categoriaActual.name : "Gastos"}</th>
                        {conAgentes && <th className="text-right">Pagos a agentes</th>}
                        {conAgentes && <th className="text-right">Total egresos</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filasMes.map((f) => (
                        <tr key={`${f.anio}-${f.mes}`}>
                          <td>
                            <Link
                              href={hrefPeriodo({ vista: "mensual", anio: f.anio, mes: f.mes, semestre: 1 }, categoryId)}
                              className="font-semibold text-accent hover:underline"
                            >
                              {monthAbbr[f.mes - 1]} {f.anio}
                            </Link>
                          </td>
                          <td className="text-right text-foreground">
                            <Montos m={f.gastos} />
                          </td>
                          {conAgentes && (
                            <td className="text-right text-foreground">
                              <Montos m={f.agentes} />
                            </td>
                          )}
                          {conAgentes && (
                            <td className="text-right font-semibold text-foreground">
                              <Montos m={f.total} />
                            </td>
                          )}
                        </tr>
                      ))}
                      <tr className="bg-background/60 font-bold">
                        <td className="text-foreground">Total {periodo.vista === "semestral" ? "semestre" : "año"}</td>
                        <td className="text-right text-foreground">
                          <Montos m={gastos} />
                        </td>
                        {conAgentes && (
                          <td className="text-right text-foreground">
                            <Montos m={agentes} />
                          </td>
                        )}
                        {conAgentes && (
                          <td className="text-right text-foreground">
                            <Montos m={total} />
                          </td>
                        )}
                      </tr>
                    </tbody>
                  </table>
                }
              />
            </section>
          )}
        </div>
      )}
      {canCreate && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-dashed border-border/70 bg-surface/40 p-4 sm:p-5">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Nueva Categoría</h2>
            <ActionForm mensajeExito="Categoría creada" action={crearCategoriaGasto} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="categoryName" className="text-xs text-muted font-medium">
                  Nombre*
                </label>
                <input id="categoryName" name="name" required className="field" placeholder="Alquiler oficina" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="categoryType" className="text-xs text-muted font-medium">
                  Tipo*
                </label>
                <select id="categoryType" name="type" required defaultValue="FIJO" className="field">
                  <option value="FIJO">Fijo (se repite mes a mes)</option>
                  <option value="VARIABLE">Variable (puntual, sin patrón)</option>
                </select>
              </div>
              <button
                type="submit"
                className="h-10 w-full sm:w-fit rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-foreground hover:bg-background transition-colors cursor-pointer"
              >
                Crear categoría
              </button>
            </ActionForm>
          </section>

          <section className="rounded-2xl border border-dashed border-border/70 bg-surface/40 p-4 sm:p-5">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Registrar Gasto</h2>
            {categories.length === 0 ? (
              <p className="text-xs text-muted">Creá primero una categoría.</p>
            ) : (
              <ActionForm mensajeExito="Gasto registrado" action={registrarGasto} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="expenseCategory" className="text-xs text-muted font-medium">
                    Categoría*
                  </label>
                  <select id="expenseCategory" name="categoryId" required className="field">
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({typeLabels[c.type]})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-3">
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="expenseAmount" className="text-xs text-muted font-medium">
                      Monto*
                    </label>
                    <input id="expenseAmount" name="amount" type="number" step="0.01" required className="field" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="expenseCurrency" className="text-xs text-muted font-medium">
                      Moneda
                    </label>
                    <select id="expenseCurrency" name="currency" defaultValue="ARS" className="field w-24">
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="expenseDate" className="text-xs text-muted font-medium">
                      Fecha
                    </label>
                    <DatePicker id="expenseDate" name="occurredAt" />
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="expenseMethod" className="text-xs text-muted font-medium">
                      Medio
                    </label>
                    <select id="expenseMethod" name="method" defaultValue="" className="field">
                      <option value="">—</option>
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="TRANSFERENCIA">Transferencia</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="expenseNotes" className="text-xs text-muted font-medium">
                    Notas
                  </label>
                  <input id="expenseNotes" name="notes" className="field" placeholder="Opcional" />
                </div>
                <button
                  type="submit"
                  className="h-10 w-full sm:w-fit rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent-strong transition-colors cursor-pointer shadow-xs"
                >
                  Registrar gasto
                </button>
              </ActionForm>
            )}
          </section>
        </div>
      )}

      {expenses.length > 0 && (
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
          Detalle de gastos — {periodo.etiqueta} ({expenses.length})
        </h2>
      )}
      <ResponsiveDataGrid
        isEmpty={expenses.length === 0}
        emptyMessage={`Sin gastos cargados en ${periodo.etiqueta.toLowerCase()}.`}
        mobileCards={
          <>
            {expenses.map((e) => (
              <div key={e.id} className="rounded-2xl border border-border/60 bg-surface p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-3 border-b border-border/40 pb-2.5">
                  <div>
                    <p className="font-bold text-foreground text-sm">{e.category.name}</p>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted bg-background border border-border px-2 py-0.5 rounded-lg mt-0.5 inline-block">
                      {typeLabels[e.category.type]}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-foreground text-base block">
                      {e.currency} {fmtMoney(Number(e.amount))}
                    </span>
                    <span className="text-xs text-muted font-medium">{fmtDate.format(e.occurredAt)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-background/50 p-2.5 rounded-xl border border-border/40">
                    <span className="text-muted block text-[10px] uppercase font-bold tracking-wider">Medio</span>
                    <span className="font-semibold text-foreground">{e.method ? methodLabels[e.method] : "—"}</span>
                  </div>
                  <div className="bg-background/50 p-2.5 rounded-xl border border-border/40">
                    <span className="text-muted block text-[10px] uppercase font-bold tracking-wider">Notas</span>
                    <span className="font-medium text-foreground truncate block">{e.notes ?? "—"}</span>
                  </div>
                </div>
              </div>
            ))}
          </>
        }
        table={
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Medio</th>
                <th className="px-4 py-3">Notas</th>
                <th className="px-4 py-3 text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id} className="border-b border-border last:border-0 hover:bg-surface">
                  <td className="px-4 py-3 text-muted font-medium">{fmtDate.format(e.occurredAt)}</td>
                  <td className="px-4 py-3 font-semibold text-foreground">
                    {e.category.name} <span className="text-xs text-muted font-normal">({typeLabels[e.category.type]})</span>
                  </td>
                  <td className="px-4 py-3 text-muted">{e.method ? methodLabels[e.method] : "—"}</td>
                  <td className="px-4 py-3 text-muted">{e.notes ?? "—"}</td>
                  <td className="px-4 py-3 text-right font-bold text-foreground">
                    {e.currency} {fmtMoney(Number(e.amount))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      />
    </div>
  );
}
