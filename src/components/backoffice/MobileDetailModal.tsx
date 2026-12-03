"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface MobileDetailModalProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  triggerLabel?: string;
  triggerClassName?: string;
  children: React.ReactNode;
}

/**
 * Modal / Bottom-Sheet reutilizable para mostrar todos los datos y acciones
 * de una fila cuando la tabla se transforma en tarjeta compacta en móvil o tablet.
 * Usa un overlay fijo (no <dialog>) para que los <dialog> nativos de acciones
 * internas (CobrarDialog, CargarConceptosDialog, etc.) sigan abriendo en el
 * top-layer del navegador por encima sin conflictos.
 */
export function MobileDetailModal({
  title,
  subtitle,
  badge,
  triggerLabel = "Ver detalle",
  triggerClassName,
  children,
}: MobileDetailModalProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          triggerClassName ??
          "inline-flex items-center justify-center gap-1.5 rounded-xl border border-border/70 bg-background/70 px-3 py-2 text-xs font-semibold text-foreground hover:border-accent/40 hover:bg-surface active:scale-[0.98] transition-all cursor-pointer"
        }
      >
        <span>{triggerLabel}</span>
        <svg className="h-3.5 w-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="sheet-enter relative flex w-full sm:max-w-lg max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-border/70 bg-surface text-foreground shadow-premium">
            {/* Indicador táctil en móvil */}
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
              <span className="h-1 w-10 rounded-full bg-border" />
            </div>

            {/* Cabecera del modal */}
            <div className="flex items-start justify-between gap-3 border-b border-border/60 px-5 py-3.5 sm:py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-foreground leading-snug break-words">
                    {title}
                  </h3>
                  {badge}
                </div>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-muted break-words">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar detalle"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/50 bg-background/60 text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Contenido scrolleable */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 safe-pb">
              {children}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/**
 * Fila clave-valor consistente para usar dentro de MobileDetailModal.
 */
export function DetailRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/40 py-2 last:border-0 text-sm">
      <span className="shrink-0 text-xs font-medium text-muted">{label}</span>
      <span
        className={`text-right tabular-nums break-words ${
          highlight ? "font-bold text-foreground" : "font-medium text-foreground/90"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
