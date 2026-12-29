import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { listClients } from "@/lib/alquileres";
import { SearchField } from "@/components/backoffice/SearchField";
import { KpiStatCard } from "@/components/backoffice/KpiStatCard";
import { ResponsiveDataGrid } from "@/components/backoffice/ResponsiveDataGrid";
import { MobileDetailModal, DetailRow } from "@/components/backoffice/MobileDetailModal";
import { PaginationBar } from "@/components/backoffice/PaginationBar";

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function ClientesPage({ searchParams }: PageProps) {
  await requirePermission("clientes.ver");
  const sp = await searchParams;
  const q = sp.q;
  const page = Number(sp.page) || 1;
  const { items: clients, total, totalPages, withPhone, withEmail } = await listClients(q, page);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground uppercase">Clientes</h1>
          <p className="text-xs text-muted mt-1">Gestión y directorio unificado de clientes, propietarios e inquilinos</p>
        </div>
      </div>

      {/* Tarjetas de Métricas Rápidas (exactas sobre toda la base) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          title="Total Clientes"
          value={total}
          subtitle={q ? "Resultados de búsqueda" : "Clientes registrados"}
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Con Teléfono"
          value={withPhone}
          subtitle="Contacto telefónico listo"
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
            </svg>
          }
        />
        <KpiStatCard
          title="Con Email"
          value={withEmail}
          subtitle="Correo registrado"
          icon={
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          }
        />
      </div>

      {/* Buscador */}
      <form className="max-w-xl">
        <SearchField defaultValue={q} placeholder="Buscar por nombre, apellido, DNI, teléfono o email..." />
      </form>

      {/* Contenedor Adaptativo */}
      <ResponsiveDataGrid
        isEmpty={clients.length === 0}
        emptyMessage={q ? "No se encontraron clientes con esa búsqueda." : "Todavía no hay clientes cargados en el sistema."}
        breakpoint="lg"
        mobileCards={
          <>
            {clients.map((c) => {
              const fullName = `${c.firstName} ${c.lastName}`.trim();
              const initials = `${c.firstName?.[0] ?? ""}${c.lastName?.[0] ?? ""}`.toUpperCase() || "CL";
              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/60 bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent font-bold text-xs border border-accent/15">
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/backoffice/clientes/${c.id}`}
                        className="block truncate text-sm font-bold text-foreground hover:text-accent transition-colors"
                      >
                        {fullName}
                      </Link>
                      <p className="text-xs text-muted tabular-nums truncate">
                        DNI/CUIT: <span className="font-medium text-foreground/85">{c.docId ?? "—"}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
                    <div className="min-w-0 text-xs text-muted truncate">
                      {c.phone ? (
                        <a href={`tel:${c.phone}`} className="font-semibold text-accent hover:underline tabular-nums">
                          {c.phone}
                        </a>
                      ) : c.email ? (
                        <span className="truncate">{c.email}</span>
                      ) : (
                        <span>Sin teléfono ni email</span>
                      )}
                    </div>

                    <MobileDetailModal
                      title={fullName}
                      subtitle={c.docId ? `DNI / CUIT ${c.docId}` : undefined}
                      triggerLabel="Detalle"
                    >
                      <div className="rounded-xl border border-border/50 bg-background/50 px-3.5 py-1">
                        <DetailRow label="DNI / CUIT" value={c.docId ?? "—"} />
                        <DetailRow
                          label="Teléfono"
                          value={
                            c.phone ? (
                              <a href={`tel:${c.phone}`} className="text-accent hover:underline">
                                {c.phone}
                              </a>
                            ) : (
                              "—"
                            )
                          }
                        />
                        <DetailRow
                          label="Email"
                          value={
                            c.email ? (
                              <a href={`mailto:${c.email}`} className="text-accent hover:underline break-all">
                                {c.email}
                              </a>
                            ) : (
                              "—"
                            )
                          }
                        />
                      </div>
                      <Link
                        href={`/backoffice/clientes/${c.id}`}
                        className="flex w-full items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-foreground hover:bg-accent-strong transition-colors"
                      >
                        Abrir ficha del cliente
                      </Link>
                    </MobileDetailModal>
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
                <th>Nombre</th>
                <th>DNI / CUIT</th>
                <th>Teléfono</th>
                <th>Email</th>
                <th className="text-right">Acción</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link
                      href={`/backoffice/clientes/${c.id}`}
                      className="font-semibold text-foreground hover:text-accent hover:underline"
                    >
                      {c.firstName} {c.lastName}
                    </Link>
                  </td>
                  <td className="text-muted whitespace-nowrap">{c.docId ?? "—"}</td>
                  <td className="text-muted whitespace-nowrap">
                    {c.phone ? (
                      <a href={`tel:${c.phone}`} className="hover:text-accent hover:underline">
                        {c.phone}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-muted">
                    {c.email ? (
                      <a href={`mailto:${c.email}`} className="hover:text-accent hover:underline">
                        {c.email}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <Link
                      href={`/backoffice/clientes/${c.id}`}
                      className="inline-flex items-center rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted hover:bg-surface hover:text-foreground transition-colors"
                    >
                      Ver ficha
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      />

      <PaginationBar page={page} totalPages={totalPages} total={total} params={{ q }} />
    </div>
  );
}
