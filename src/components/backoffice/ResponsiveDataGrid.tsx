import React from "react";

interface ResponsiveDataGridProps {
  table: React.ReactNode;
  mobileCards: React.ReactNode;
  emptyMessage?: string;
  isEmpty?: boolean;
  /**
   * Corte a partir del cual se muestra la tabla de escritorio.
   * Por defecto "lg" (1024px) para que en tablets verticales (768px–1023px)
   * tampoco se aplasten tablas con muchas columnas y se vean en grilla de 2 tarjetas.
   */
  breakpoint?: "md" | "lg" | "xl";
}

const breakpointClasses = {
  md: {
    cards: "grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:hidden",
    table: "hidden md:block",
  },
  lg: {
    cards: "grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:hidden",
    table: "hidden lg:block",
  },
  xl: {
    cards: "grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:hidden",
    table: "hidden xl:block",
  },
} as const;

export function ResponsiveDataGrid({
  table,
  mobileCards,
  emptyMessage = "No hay datos para mostrar.",
  isEmpty = false,
  breakpoint = "lg",
}: ResponsiveDataGridProps) {
  if (isEmpty) {
    return (
      <div className="rounded-2xl border border-border/60 bg-surface p-10 sm:p-12 text-center shadow-xs">
        <p className="text-sm text-muted">{emptyMessage}</p>
      </div>
    );
  }

  const bp = breakpointClasses[breakpoint];

  return (
    <>
      {/* Vista Móvil / Tablet: Tarjetas Adaptativas */}
      <div className={bp.cards}>{mobileCards}</div>

      {/* Vista Desktop: Tabla de Datos */}
      <div className={`${bp.table} overflow-x-auto rounded-2xl border border-border/60 bg-surface shadow-sm`}>
        {table}
      </div>
    </>
  );
}
