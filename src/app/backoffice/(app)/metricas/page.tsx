import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { obtenerMetricas, resolverPeriodo, type Metricas } from "@/lib/metricas";
import { ETIQUETA_DISPOSITIVO, ETIQUETA_ORIGEN, ETIQUETA_SISTEMA, ORIGENES_IA } from "@/lib/eventos";
import { operationLabel } from "@/lib/format";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { SeccionTabs } from "@/components/backoffice/SeccionTabs";

// Tablero de métricas del sitio público (docs/plan-metricas.md). Los
// datos los registra /api/eventos desde el día que se activó: no hay
// historia anterior.

interface PageProps {
  searchParams: Promise<{ periodo?: string }>;
}

const fmt = (n: number) => n.toLocaleString("es-AR");
const pct = (parte: number, total: number) => (total > 0 ? `${Math.round((parte / total) * 100)}%` : "—");

function mesesRecientes(ahora: Date): { clave: string; etiqueta: string }[] {
  const nombres = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const salida = [];
  // Mes argentino actual (a las 00-03 UTC todavía es el día anterior acá).
  const local = new Date(ahora.getTime() - 3 * 3_600_000);
  for (let i = 0; i < 6; i++) {
    const f = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - i, 1));
    const clave = `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, "0")}`;
    salida.push({ clave, etiqueta: `${nombres[f.getUTCMonth()]} ${f.getUTCFullYear()}` });
  }
  return salida;
}

export default async function MetricasPage({ searchParams }: PageProps) {
  await requirePermission("metricas.ver");
  const sp = await searchParams;
  const periodo = resolverPeriodo(sp.periodo);
  const m = await obtenerMetricas(periodo);
  const ahora = new Date();

  return (
    <div className="space-y-8">
      <div>
        <SeccionTabs ruta="/backoffice/metricas" />
        <h1 className="mb-1 text-xl font-semibold text-foreground">Métricas del sitio</h1>
        <p className="text-sm text-muted">
          Qué se busca, qué propiedades se miran y de dónde llegan las visitas — {periodo.etiqueta}. Medición anónima, sin
          cookies.
        </p>
        <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-foreground">
          <strong>Tu navegación no se cuenta</strong> mientras tengas abierto el backoffice en este navegador: el sitio
          descarta las visitas del equipo para no mezclarlas con la demanda real. Tampoco cuenta bots ni navegadores con
          &quot;no rastrear&quot;. Para probar, abrí el sitio en una ventana de incógnito (sin iniciar sesión) y después
          volvé acá.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 max-w-full">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full rounded-2xl border border-border/60 bg-surface p-1.5 shadow-sm">
          {(["7", "30", "90"] as const).map((n) => (
            <Link
              key={n}
              href={`/backoffice/metricas?periodo=${n}`}
              className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition-all ${
                periodo.clave === n ? "bg-accent text-accent-foreground shadow-sm" : "text-muted hover:bg-background hover:text-foreground"
              }`}
            >
              {n} días
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full rounded-2xl border border-border/60 bg-surface p-1.5 shadow-sm">
          {mesesRecientes(ahora).map((mes) => (
            <Link
              key={mes.clave}
              href={`/backoffice/metricas?periodo=${mes.clave}`}
              className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                periodo.clave === mes.clave ? "bg-accent text-accent-foreground shadow-sm" : "text-muted hover:bg-background hover:text-foreground"
              }`}
            >
              {mes.etiqueta}
            </Link>
          ))}
        </div>
      </div>

      <Tarjetas m={m} />

      <Seccion titulo="Evolución diaria">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <MiniBarras titulo="Visitas" serie={m.serie.map((s) => ({ dia: s.dia, valor: s.visitas }))} />
          <MiniBarras titulo="Búsquedas" serie={m.serie.map((s) => ({ dia: s.dia, valor: s.busquedas }))} />
          <MiniBarras titulo="Consultas (WhatsApp y formulario)" serie={m.serie.map((s) => ({ dia: s.dia, valor: s.consultas }))} />
        </div>
      </Seccion>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <Seccion titulo="Dispositivo" nota="Desde qué equipo entran y desde cuál consultan.">
          <TablaDispositivos filas={m.dispositivos.map((d) => ({ ...d, nombre: ETIQUETA_DISPOSITIVO[d.clave] }))} />
          <p className="mt-3 text-xs text-muted">
            El iPad con Safari se presenta como una Mac: cuenta como computadora.
          </p>
        </Seccion>
        <Seccion titulo="Sistema" nota="Android, iPhone, Windows o Mac.">
          <TablaDispositivos filas={m.sistemas.map((s) => ({ ...s, nombre: ETIQUETA_SISTEMA[s.clave] }))} />
        </Seccion>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <Seccion titulo="Origen del tráfico" nota="De dónde llegó cada visita. Las IA se cuentan por separado.">
          <Origenes m={m} />
        </Seccion>
        <Seccion titulo="Qué se busca" nota="Combinaciones de operación, tipo y ciudad, contra lo publicado hoy.">
          <DemandaOferta m={m} />
        </Seccion>
      </div>

      <Seccion titulo="Propiedades más vistas" nota="Vistas de ficha (una por visita), clics a WhatsApp desde la ficha y veces que se tocó compartir.">
        <MasVistas m={m} />
      </Seccion>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <Seccion titulo="Búsquedas sin resultados" nota="Demanda que hoy no tenemos: señal para salir a captar.">
          <SinResultados m={m} />
        </Seccion>
        <Seccion titulo="Calles y zonas escritas a mano">
          <Tabla
            vacio="Nadie buscó por calle o zona en este período."
            columnas={["Texto buscado", "Búsquedas", "Sin resultados"]}
            filas={m.calles.map((c) => [c.texto, fmt(c.busquedas), fmt(c.sinResultados)])}
          />
          <p className="mt-3 text-xs text-muted">
            Búsquedas por código: {fmt(m.codigos.busquedas)}
            {m.codigos.sinResultados > 0 && ` (${fmt(m.codigos.sinResultados)} con un código que no está publicado)`}.
          </p>
        </Seccion>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <Seccion titulo="Rangos de precio buscados">
          <Tabla
            vacio="Nadie filtró por precio en este período."
            columnas={["Operación", "Desde", "Hasta", "Búsquedas"]}
            filas={m.precios.map((p) => [
              p.operacion ? operationLabel(p.operacion) : "Cualquiera",
              p.precioMin ? `$ ${fmt(Number(p.precioMin))}` : "—",
              p.precioMax ? `$ ${fmt(Number(p.precioMax))}` : "—",
              fmt(p.busquedas),
            ])}
          />
        </Seccion>
        <Seccion titulo="Dormitorios pedidos">
          <Tabla
            vacio="Nadie filtró por dormitorios en este período."
            columnas={["Mínimo de dormitorios", "Búsquedas"]}
            filas={m.dormitorios.map((d) => [d.valor, fmt(d.busquedas)])}
          />
        </Seccion>
      </div>

      <Seccion
        titulo="Publicadas sin ninguna vista"
        nota={`${fmt(m.sinVistas.total)} propiedades publicadas no tuvieron vistas en el período. Se muestran las 20 publicadas hace más tiempo.`}
      >
        <Tabla
          vacio="Todas las propiedades publicadas tuvieron al menos una vista."
          columnas={["Código", "Propiedad", "Operación", "Ciudad"]}
          filas={m.sinVistas.muestra.map((l) => [
            <Link key={l.id} href={`/backoffice/propiedades/${l.id}`} className="font-medium text-accent hover:underline">
              {l.code ?? "—"}
            </Link>,
            l.title,
            operationLabel(l.operationType),
            l.city ?? "—",
          ])}
        />
      </Seccion>
    </div>
  );
}

function Tarjetas({ m }: { m: Metricas }) {
  const consultas = m.clicsWhatsapp + m.pedidosWeb;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
      <KpiStatCard
        title="Visitas"
        value={fmt(m.visitas)}
        subtitle={`${pct(m.dispositivos.find((d) => d.clave === "mobile")?.visitas ?? 0, m.visitas)} desde el celular`}
      />
      <KpiStatCard title="Búsquedas" value={fmt(m.busquedas)} subtitle="Con al menos un filtro" />
      <KpiStatCard title="Fichas vistas" value={fmt(m.vistasFicha)} subtitle="Una por propiedad y visita" />
      <KpiStatCard title="Clics a WhatsApp" value={fmt(m.clicsWhatsapp)} subtitle={`${fmt(m.compartidas)} veces se tocó compartir`} />
      <KpiStatCard title="Pedidos por formulario" value={fmt(m.pedidosWeb)} subtitle="Entraron a Pedidos desde la web" />
      <KpiStatCard
        title="Visitas que consultan"
        value={pct(m.visitasConConsulta, m.visitas)}
        subtitle={`${fmt(m.visitasConConsulta)} visitas · ${fmt(consultas)} consultas`}
      />
    </div>
  );
}

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border/60 bg-surface p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-foreground">{titulo}</h2>
      {nota && <p className="mt-0.5 text-xs text-muted">{nota}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Tabla({ columnas, filas, vacio }: { columnas: string[]; filas: React.ReactNode[][]; vacio: string }) {
  if (filas.length === 0) return <p className="text-sm text-muted">{vacio}</p>;
  return (
    <>
      {/* Vista móvil: tarjetas compactas con clave/valor */}
      <div className="grid grid-cols-1 gap-2.5 md:hidden">
        {filas.map((fila, i) => (
          <div
            key={i}
            className="rounded-xl border border-border/60 bg-background/50 p-3.5 text-sm space-y-2"
          >
            <div className="font-semibold text-foreground break-words">{fila[0]}</div>
            {fila.length > 1 && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-border/40 pt-2 text-xs">
                {fila.slice(1).map((celda, j) => (
                  <div key={j} className="flex flex-col">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {columnas[j + 1] || "Valor"}
                    </span>
                    <span className="font-semibold text-foreground tabular-nums">{celda}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Vista desktop: tabla */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-border/50">
        <table className="bo-table">
          <thead>
            <tr>
              {columnas.map((c, i) => (
                <th key={c} className={i > 0 ? "text-right" : ""}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila, i) => (
              <tr key={i}>
                {fila.map((celda, j) => (
                  <td key={j} className={`text-foreground ${j > 0 ? "text-right tabular-nums" : ""}`}>
                    {celda}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Barras diarias de una sola medida, un solo color. Cada barra muestra
// el día y el valor al pasar el mouse (title nativo + resaltado).
function MiniBarras({ titulo, serie }: { titulo: string; serie: { dia: string; valor: number }[] }) {
  const max = Math.max(1, ...serie.map((s) => s.valor));
  const total = serie.reduce((t, s) => t + s.valor, 0);
  const alto = 96;
  const ancho = Math.max(serie.length * 10, 100);
  const paso = ancho / Math.max(serie.length, 1);
  const barra = Math.max(2, paso - 2);
  const fecha = (dia: string) => {
    const [y, mo, d] = dia.split("-");
    return `${d}/${mo}/${y}`;
  };
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{titulo}</span>
        <span className="text-lg font-bold tabular-nums text-foreground">{fmt(total)}</span>
      </div>
      <svg viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" className="h-24 w-full" role="img" aria-label={`${titulo} por día`}>
        <line x1="0" y1={alto - 0.5} x2={ancho} y2={alto - 0.5} className="stroke-border" strokeWidth="1" />
        {serie.map((s, i) => {
          const h = s.valor === 0 ? 0 : Math.max(2, (s.valor / max) * (alto - 4));
          return (
            <g key={s.dia} className="group">
              <title>{`${fecha(s.dia)}: ${fmt(s.valor)}`}</title>
              {/* Zona de hover más grande que la barra. */}
              <rect x={i * paso} y="0" width={paso} height={alto} fill="transparent" />
              <rect
                x={i * paso + (paso - barra) / 2}
                y={alto - h}
                width={barra}
                height={h}
                rx="1.5"
                className="fill-accent/70 transition-colors group-hover:fill-accent"
              />
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted">
        <span>{serie[0] ? fecha(serie[0].dia).slice(0, 5) : ""}</span>
        <span>máx. {fmt(max === 1 && total === 0 ? 0 : max)} por día</span>
        <span>{serie.at(-1) ? fecha(serie.at(-1)!.dia).slice(0, 5) : ""}</span>
      </div>
    </div>
  );
}

function TablaDispositivos({
  filas,
}: {
  filas: { nombre: string; visitas: number; whatsapp: number; formulario: number }[];
}) {
  return (
    <Tabla
      vacio="Todavía no hay visitas registradas en este período."
      columnas={["", "Visitas", "WhatsApp", "Formulario", "Consultas / visita"]}
      filas={filas.map((f) => [
        <span key={f.nombre} className="font-medium">
          {f.nombre}
        </span>,
        fmt(f.visitas),
        fmt(f.whatsapp),
        fmt(f.formulario),
        pct(f.whatsapp + f.formulario, f.visitas),
      ])}
    />
  );
}

function Origenes({ m }: { m: Metricas }) {
  if (m.origenes.length === 0) return <p className="text-sm text-muted">Todavía no hay visitas registradas en este período.</p>;
  const max = Math.max(...m.origenes.map((o) => o.visitas));
  const desdeIA = m.origenes.filter((o) => ORIGENES_IA.includes(o.origen)).reduce((t, o) => t + o.visitas, 0);
  return (
    <div>
      <ul className="space-y-2">
        {m.origenes.map((o) => (
          <li key={o.origen} className="grid grid-cols-[6rem_1fr_4.25rem] sm:grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2.5 sm:gap-3 text-xs sm:text-sm">
            <span className="truncate text-foreground">{ETIQUETA_ORIGEN[o.origen]}</span>
            <span className="h-2.5 rounded-full bg-border/40">
              <span className="block h-full rounded-full bg-accent/80" style={{ width: `${(o.visitas / max) * 100}%` }} />
            </span>
            <span className="text-right tabular-nums text-foreground">
              {fmt(o.visitas)} <span className="text-xs text-muted">{pct(o.visitas, m.visitas)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">
        Desde asistentes de IA: {fmt(desdeIA)} visitas ({pct(desdeIA, m.visitas)}). &quot;Directo&quot; incluye links abiertos
        desde WhatsApp y otras apps que no informan de dónde vienen.
      </p>
    </div>
  );
}

function DemandaOferta({ m }: { m: Metricas }) {
  return (
    <Tabla
      vacio="Nadie filtró por operación, tipo o ciudad en este período."
      columnas={["Búsqueda", "Búsquedas", "Sin resultados", "Publicadas hoy"]}
      filas={m.combinaciones.map((c) => [
        [c.tipo ?? "Cualquier tipo", c.operacion ? `en ${operationLabel(c.operacion).toLowerCase()}` : null, c.ciudad ? `en ${c.ciudad}` : null]
          .filter(Boolean)
          .join(" "),
        fmt(c.busquedas),
        fmt(c.sinResultados),
        <span key="stock" className={c.stock === 0 ? "font-semibold text-rose-600 dark:text-rose-400" : ""}>
          {fmt(c.stock)}
        </span>,
      ])}
    />
  );
}

function MasVistas({ m }: { m: Metricas }) {
  return (
    <Tabla
      vacio="Todavía no hay fichas vistas en este período."
      columnas={["Propiedad", "Vistas", "WhatsApp", "Consulta / vista", "Compartida"]}
      filas={m.masVistas.map((p) => [
        <span key={p.id} className="flex flex-col">
          <Link href={`/backoffice/propiedades/${p.id}`} className="font-medium text-accent hover:underline">
            {p.code ? `Código ${p.code}` : `#${p.id}`}
            {!p.isActive && <span className="ml-2 text-xs font-normal text-muted">(ya no publicada)</span>}
          </Link>
          <span className="text-xs text-muted">
            {p.propertyType} · {operationLabel(p.operationType)}
            {p.city ? ` · ${p.city}` : ""}
          </span>
        </span>,
        fmt(p.vistas),
        fmt(p.consultas),
        pct(p.consultas, p.vistas),
        fmt(p.compartidas),
      ])}
    />
  );
}

const ETIQUETA_FILTRO: Record<string, string> = {
  operacion: "Operación",
  tipo: "Tipo",
  ciudad: "Ciudad",
  precioMin: "Desde $",
  precioMax: "Hasta $",
  dormitorios: "Dorm. mín.",
  aptoCredito: "Apto crédito",
  calle: "Calle",
};

function describirFiltros(filtros: Record<string, string>): string {
  return Object.entries(filtros)
    .filter(([clave]) => clave in ETIQUETA_FILTRO)
    .map(([clave, valor]) => {
      if (clave === "operacion") return operationLabel(valor);
      if (clave === "aptoCredito") return "Apto crédito";
      if (clave === "tipo" || clave === "ciudad") return valor;
      return `${ETIQUETA_FILTRO[clave]} ${valor}`;
    })
    .join(" · ");
}

function SinResultados({ m }: { m: Metricas }) {
  return (
    <Tabla
      vacio="Todas las búsquedas encontraron algo en este período."
      columnas={["Filtros usados", "Veces"]}
      filas={m.sinResultados.map((s) => [describirFiltros(s.filtros), fmt(s.busquedas)])}
    />
  );
}
