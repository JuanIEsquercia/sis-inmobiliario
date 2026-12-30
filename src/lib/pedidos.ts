import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import type { PedidoEstado } from "@/generated/prisma/client";

const tomadoPorSelect = { select: { firstName: true, lastName: true, username: true } } as const;

// Mismo criterio que creatorLabel (lib/presupuestos.ts) — nombre y
// apellido si están cargados, si no el username.
export function tomadoLabel(profile: { firstName: string | null; lastName: string | null; username: string } | null) {
  if (!profile) return null;
  return profile.firstName && profile.lastName ? `${profile.firstName} ${profile.lastName}` : `@${profile.username}`;
}

// creadoPor es null cuando el pedido vino del formulario público de la
// landing (ver crearPedidoPublico) — no es que falte el dato, es que no
// hay ningún agente detrás.
export function creadoPorLabel(profile: { username: string } | null) {
  return profile ? `@${profile.username}` : "Sitio web";
}

const PEDIDOS_PAGE_SIZE = 50;

// Estados en los que un pedido se puede tomar. Descartado y Conseguido
// ya están cerrados: no cuentan como abiertos ni como libres (ERP-04).
const ESTADOS_TOMABLES: PedidoEstado[] = ["ABIERTO", "EN_BUSQUEDA"];

export function esTomable(p: { estado: string }): boolean {
  return (ESTADOS_TOMABLES as string[]).includes(p.estado);
}

export async function getPedidos(estado?: PedidoEstado, page = 1) {
  const safePage = Math.max(1, page);
  const where = estado ? { estado } : undefined;
  // Los contadores se calculan sobre todos los pedidos del filtro, no
  // solo sobre la página que se muestra.
  const tomables = estado ? (esTomable({ estado }) ? [estado] : []) : ESTADOS_TOMABLES;

  const [items, total, totalAbiertos, libresParaTomar] = await withRetry(() =>
    Promise.all([
      prisma.pedido.findMany({
        where,
        include: { creadoPor: { select: { username: true } }, tomadoPor: tomadoPorSelect },
        orderBy: { createdAt: "desc" },
        skip: (safePage - 1) * PEDIDOS_PAGE_SIZE,
        take: PEDIDOS_PAGE_SIZE,
      }),
      prisma.pedido.count({ where }),
      prisma.pedido.count({ where: { estado: { in: tomables } } }),
      prisma.pedido.count({ where: { estado: { in: tomables }, tomadoPorId: null } }),
    ])
  );

  return {
    items,
    total,
    totalPages: Math.max(1, Math.ceil(total / PEDIDOS_PAGE_SIZE)),
    totalAbiertos,
    libresParaTomar,
  };
}

export async function getPedidoById(id: number) {
  return withRetry(() =>
    prisma.pedido.findUnique({
      where: { id },
      include: {
        creadoPor: { select: { username: true } },
        tomadoPor: tomadoPorSelect,
        matchedListing: { select: { id: true, title: true } },
      },
    })
  );
}
