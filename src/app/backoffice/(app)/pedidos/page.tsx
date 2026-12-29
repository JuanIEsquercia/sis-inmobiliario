import Link from "next/link";
import { ActionForm } from "@/components/backoffice/ActionForm";
import { getPedidos, tomadoLabel, creadoPorLabel, esTomable } from "@/lib/pedidos";
import { PedidoEstadoBadge } from "@/components/backoffice/PedidoEstadoBadge";
import { requirePermission } from "@/lib/auth";
import { tomarPedido, soltarPedido } from "./actions";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";
import type { PedidoEstado } from "@/generated/prisma/client";

const estados: { value: PedidoEstado | undefined; label: string }[] = [
  { value: undefined, label: "Todos" },
  { value: "ABIERTO", label: "Abiertos" },
  { value: "EN_BUSQUEDA", label: "En búsqueda" },
  { value: "CONSEGUIDO", label: "Conseguidos" },
  { value: "DESCARTADO", label: "Descartados" },
];

interface PageProps {
  searchParams: Promise<{ estado?: string; page?: string }>;
}

export default async function PedidosPage({ searchParams }: PageProps) {
  const profile = await requirePermission("pedidos.ver");
  const sp = await searchParams;
  const estadoFiltro = sp.estado as PedidoEstado | undefined;
  const page = Number(sp.page) || 1;
  const { items: pedidos, total, totalPages, totalAbiertos, libresParaTomar } = await getPedidos(estadoFiltro, page);
  const canTomar = profile.permissions.includes("pedidos.estado");

  return (
    <div className="space-y-6">
      {/* Header y Acción Principal */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Pedidos de Clientes</h1>
          <p className="text-xs text-muted mt-1">Gestión de búsquedas activas de inmuebles y asignación de agentes</p>
        </div>
        {profile.permissions.includes("pedidos.crear") && (
          <Link
            href="/backoffice/pedidos/nuevo"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground transition-all hover:bg-accent-strong hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm shadow-accent/10 shrink-0"
          >
            Nuevo pedido
          </Link>
        )}
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          title="Total Pedidos"
          value={total}
          subtitle={estadoFiltro ? `Filtro: ${estadoFiltro}` : "Registrados en el sistema"}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          }
        />
        <KpiStatCard
          title="Abiertos / En Búsqueda"
          value={totalAbiertos}
          subtitle="Búsquedas activas hoy"
          badge={{ label: "Activos", variant: "accent" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Pedidos Libres"
          value={libresParaTomar}
          subtitle="Sin agente asignado"
          badge={{ label: libresParaTomar > 0 ? "Disponibles" : "Al día", variant: libresParaTomar > 0 ? "warning" : "success" }}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          }
        />
      </div>

      {/* Filtros por Estado (scroll horizontal limpio en móvil) */}
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider overflow-x-auto pb-1 no-scrollbar">
        {estados.map((e) => (
          <Link
            key={e.label}
            href={e.value ? `/backoffice/pedidos?estado=${e.value}` : "/backoffice/pedidos"}
            className={`shrink-0 rounded-xl px-4 py-2.5 border transition-all duration-200 cursor-pointer ${
              estadoFiltro === e.value
                ? "bg-accent border-accent text-accent-foreground shadow-md shadow-accent/10"
                : "border-border/60 bg-surface text-muted hover:text-foreground hover:border-accent/40"
            }`}
          >
            {e.label}
          </Link>
        ))}
      </div>

      {/* Grid Adaptativo */}
      <ResponsiveDataGrid
        isEmpty={pedidos.length === 0}
        emptyMessage="No hay pedidos registrados para esta categoría."
        breakpoint="lg"
        mobileCards={
          <>
            {pedidos.map((p) => {
              const isMine = p.tomadoPorId === profile.id;
              const isTaken = Boolean(p.tomadoPorId);
              const agenteTomador = tomadoLabel(p.tomadoPor);
              const buscaText = `${p.operationType}${p.propertyType ? ` · ${p.propertyType}` : ""}`;

              return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/backoffice/pedidos/${p.id}`}
                        className="text-sm font-bold text-foreground hover:text-accent leading-snug"
                      >
                        {p.clienteNombre}
                      </Link>
                      <PedidoEstadoBadge estado={p.estado} />
                    </div>
                    <p className="text-xs font-semibold text-accent">
                      {buscaText}
                      {p.zona ? <span className="font-normal text-muted"> · {p.zona}</span> : null}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                    <span className={`text-xs truncate ${agenteTomador ? "font-medium text-foreground/85" : "italic text-muted"}`}>
                      {agenteTomador ? `Tomado: ${agenteTomador}` : "Libre"}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canTomar && !isTaken && esTomable(p) && (
                        <ActionForm mensajeExito="Pedido tomado" action={tomarPedido.bind(null, p.id)}>
                          <button
                            type="submit"
                            className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer"
                          >
                            Tomar
                          </button>
                        </ActionForm>
                      )}
                      <MobileDetailModal
                        title={p.clienteNombre}
                        subtitle={buscaText}
                        badge={<PedidoEstadoBadge estado={p.estado} />}
                        triggerLabel="Detalle"
                      >
                        <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                          <DetailRow label="Busca" value={buscaText} highlight />
                          <DetailRow label="Zona" value={p.zona ?? "—"} />
                          <DetailRow label="Cargado por" value={creadoPorLabel(p.creadoPor)} />
                          <DetailRow label="Tomado por" value={agenteTomador ?? "Libre (sin asignar)"} />
                        </div>

                        {canTomar && (isMine || (!isTaken && esTomable(p))) && (
                          <div className="rounded-xl border border-border/50 bg-background/30 p-3.5">
                            {isMine ? (
                              <ActionForm mensajeExito="Pedido liberado" action={soltarPedido.bind(null, p.id)}>
                                <button
                                  type="submit"
                                  className="w-full rounded-xl border border-border bg-surface py-2 text-xs font-bold text-foreground hover:bg-background cursor-pointer"
                                >
                                  Soltar pedido
                                </button>
                              </ActionForm>
                            ) : (
                              <ActionForm mensajeExito="Pedido tomado" action={tomarPedido.bind(null, p.id)}>
                                <button
                                  type="submit"
                                  className="w-full rounded-xl bg-accent py-2 text-xs font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer"
                                >
                                  Tomar pedido
                                </button>
                              </ActionForm>
                            )}
                          </div>
                        )}

                        <Link
                          href={`/backoffice/pedidos/${p.id}`}
                          className="flex w-full items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-bold text-foreground hover:bg-background transition-colors"
                        >
                          Abrir ficha del pedido
                        </Link>
                      </MobileDetailModal>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        }
        table={
          <table className="bo-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Busca</th>
                <th>Zona</th>
                <th>Cargado por</th>
                <th>Tomado por</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link
                      href={`/backoffice/pedidos/${p.id}`}
                      className="font-semibold text-foreground hover:text-accent hover:underline"
                    >
                      {p.clienteNombre}
                    </Link>
                  </td>
                  <td className="text-muted">
                    <span className="font-medium text-foreground">{p.operationType}</span>
                    {p.propertyType ? ` · ${p.propertyType}` : ""}
                  </td>
                  <td className="text-muted">{p.zona ?? "—"}</td>
                  <td className="text-muted">{creadoPorLabel(p.creadoPor)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      {tomadoLabel(p.tomadoPor) ? (
                        <span className="font-semibold text-foreground">{tomadoLabel(p.tomadoPor)}</span>
                      ) : (
                        <span className="text-muted/60 italic">Libre</span>
                      )}
                      {canTomar &&
                        (p.tomadoPorId === profile.id ? (
                          <ActionForm mensajeExito="Pedido liberado" action={soltarPedido.bind(null, p.id)}>
                            <button
                              type="submit"
                              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold hover:bg-surface cursor-pointer"
                            >
                              Soltar
                            </button>
                          </ActionForm>
                        ) : !p.tomadoPorId && esTomable(p) ? (
                          <ActionForm mensajeExito="Pedido tomado" action={tomarPedido.bind(null, p.id)}>
                            <button
                              type="submit"
                              className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-bold text-accent-foreground hover:bg-accent-strong cursor-pointer"
                            >
                              Tomar
                            </button>
                          </ActionForm>
                        ) : null)}
                    </div>
                  </td>
                  <td>
                    <PedidoEstadoBadge estado={p.estado} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} params={{ estado: sp.estado }} />
    </div>
  );
}
