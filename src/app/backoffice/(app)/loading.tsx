export default function BackofficeLoading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Cargando">
      {/* Título */}
      <div className="h-7 w-48 sm:w-64 rounded-xl bg-border/60" />

      {/* Fila de tarjetas tipo KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-border/60 bg-surface p-5">
            <div className="h-3 w-24 rounded bg-border/70" />
            <div className="mt-3 h-7 w-20 rounded bg-border/50" />
            <div className="mt-2 h-2.5 w-32 rounded bg-border/40" />
          </div>
        ))}
      </div>

      {/* Tarjetas adaptativas en móvil/tablet (< lg) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-border/60 bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="h-4 w-36 rounded bg-border/60" />
              <div className="h-4 w-16 rounded-full bg-border/50" />
            </div>
            <div className="h-3 w-48 rounded bg-border/40" />
            <div className="flex items-center justify-between border-t border-border/40 pt-3">
              <div className="h-5 w-24 rounded bg-border/60" />
              <div className="h-8 w-20 rounded-xl bg-border/50" />
            </div>
          </div>
        ))}
      </div>

      {/* Tabla en escritorio (lg+) */}
      <div className="hidden lg:block overflow-hidden rounded-2xl border border-border/60 bg-surface">
        <div className="border-b border-border/60 bg-background/60 px-4 py-3.5">
          <div className="h-3 w-48 rounded bg-border/70" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border/40 px-4 py-4 last:border-0">
            <div className="h-3 w-16 rounded bg-border/50" />
            <div className="h-3 flex-1 rounded bg-border/40" />
            <div className="h-3 w-24 rounded bg-border/50" />
            <div className="h-3 w-20 rounded bg-border/40" />
          </div>
        ))}
      </div>
    </div>
  );
}
