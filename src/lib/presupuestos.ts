import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import type { BudgetRecipient } from "@/generated/prisma/client";

// Mismo criterio que agentLabel (lib/caja.ts) — acá el creador siempre
// existe (no es opcional como un agente asignado), pero firstName/
// lastName sí pueden faltar en un Profile viejo, así que se cae al
// username en vez de imprimir "null null".
export function creatorLabel(profile: { firstName: string | null; lastName: string | null; username: string }) {
  return profile.firstName && profile.lastName ? `${profile.firstName} ${profile.lastName}` : `@${profile.username}`;
}

// Bimonetario: nunca se suma ARS con USD. Devuelve un total por cada
// moneda presente entre los ítems, ordenado (ARS antes que USD por
// orden alfabético). Vacío si no hay ítems.
export function budgetTotalsByCurrency(items: { amount: unknown; currency: string }[]): { currency: string; total: number }[] {
  const byCurrency = new Map<string, number>();
  for (const i of items) {
    byCurrency.set(i.currency, (byCurrency.get(i.currency) ?? 0) + Number(i.amount));
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

// "USD 1.200 · ARS 350.000" — una línea compacta para listados. Cadena
// vacía si no hay ítems.
export function formatBudgetTotals(totals: { currency: string; total: number }[]): string {
  return totals.map((t) => `${t.currency} ${t.total.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`).join(" · ");
}

export function itemsByRecipient<T extends { recipient: BudgetRecipient }>(
  items: T[],
  recipient: BudgetRecipient
): T[] {
  return items.filter((i) => i.recipient === recipient);
}

const budgetInclude = {
  items: { orderBy: { sortOrder: "asc" as const } },
  createdBy: { select: { firstName: true, lastName: true, username: true } },
};

// Listado propio del módulo — funciona como el "historial" de
// presupuestos que pidió el usuario: quién lo hizo, de qué tipo, sobre
// qué propiedad (texto libre, nunca exige una Unit cargada).
const BUDGETS_PAGE_SIZE = 50;

export async function getBudgets(query?: string, page = 1) {
  const safePage = Math.max(1, page);
  const q = query?.trim();
  const where = q
    ? {
        OR: [
          { unitDetail: { contains: q, mode: "insensitive" as const } },
          { tenantName: { contains: q, mode: "insensitive" as const } },
          { buyerName: { contains: q, mode: "insensitive" as const } },
          { ownerName: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : undefined;

  const [items, total] = await withRetry(() =>
    Promise.all([
      prisma.budget.findMany({
        where,
        include: budgetInclude,
        orderBy: { createdAt: "desc" },
        skip: (safePage - 1) * BUDGETS_PAGE_SIZE,
        take: BUDGETS_PAGE_SIZE,
      }),
      prisma.budget.count({ where }),
    ])
  );

  return {
    items,
    total,
    totalPages: Math.max(1, Math.ceil(total / BUDGETS_PAGE_SIZE)),
  };
}

export async function getBudgetById(id: number) {
  return withRetry(() => prisma.budget.findUnique({ where: { id }, include: budgetInclude }));
}

// Catálogo administrable de conceptos frecuentes (ver comentario en el
// modelo BudgetConcept) — mismo patrón de búsqueda que listClients.
export async function getBudgetConcepts(query?: string) {
  const q = query?.trim();
  return withRetry(() =>
    prisma.budgetConcept.findMany({
      where: q ? { name: { contains: q, mode: "insensitive" } } : undefined,
      orderBy: { name: "asc" },
    })
  );
}
