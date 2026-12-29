import Link from "next/link";

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total?: number;
  /** Parámetros actuales de búsqueda para conservarlos al cambiar de página. */
  params?: Record<string, string | undefined>;
}

export function PaginationBar({ page, totalPages, total, params = {} }: PaginationBarProps) {
  if (totalPages <= 1) return null;

  function hrefFor(targetPage: number): string {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (k !== "page" && v !== undefined && v !== "") {
        u.set(k, v);
      }
    }
    if (targetPage > 1) {
      u.set("page", String(targetPage));
    }
    const qs = u.toString();
    return qs ? `?${qs}` : "?";
  }

  return (
    <nav
      aria-label="Paginación"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-surface px-4 py-3 text-xs shadow-xs tabular-nums"
    >
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          className="inline-flex items-center gap-1 rounded-xl border border-border/60 bg-background/60 px-3 py-1.5 font-semibold text-accent hover:bg-surface transition-colors"
        >
          ← Anterior
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-xl border border-border/40 px-3 py-1.5 font-medium text-muted/50 select-none">
          ← Anterior
        </span>
      )}

      <span className="font-medium text-muted text-center">
        Página <strong className="text-foreground">{page}</strong> de{" "}
        <strong className="text-foreground">{totalPages}</strong>
        {total !== undefined && (
          <span className="hidden sm:inline text-muted/80"> · {total.toLocaleString("es-AR")} registros</span>
        )}
      </span>

      {page < totalPages ? (
        <Link
          href={hrefFor(page + 1)}
          className="inline-flex items-center gap-1 rounded-xl border border-border/60 bg-background/60 px-3 py-1.5 font-semibold text-accent hover:bg-surface transition-colors"
        >
          Siguiente →
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-xl border border-border/40 px-3 py-1.5 font-medium text-muted/50 select-none">
          Siguiente →
        </span>
      )}
    </nav>
  );
}
