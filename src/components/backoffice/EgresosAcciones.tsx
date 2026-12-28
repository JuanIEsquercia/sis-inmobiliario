"use client";

import { useRef } from "react";
import { ActionForm } from "./ActionForm";
import { DatePicker } from "./DatePicker";
import { crearCategoriaGasto, registrarGasto } from "@/app/backoffice/(app)/caja/actions";

const typeLabels: Record<string, string> = { FIJO: "Fijo", VARIABLE: "Variable" };

interface Categoria {
  id: number;
  name: string;
  type: string;
}

// Botones de carga de Egresos: los formularios viven en ventanas y no
// en el medio de la página, así el resumen del período y el detalle de
// gastos quedan juntos.
export function EgresosAcciones({ categories }: { categories: Categoria[] }) {
  const gastoRef = useRef<HTMLDialogElement>(null);
  const categoriaRef = useRef<HTMLDialogElement>(null);

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => categoriaRef.current?.showModal()}
        className="h-10 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-foreground hover:bg-background transition-colors cursor-pointer"
      >
        Nueva categoría
      </button>
      <button
        type="button"
        onClick={() => gastoRef.current?.showModal()}
        disabled={categories.length === 0}
        title={categories.length === 0 ? "Creá primero una categoría" : undefined}
        className="h-10 rounded-xl bg-accent px-5 text-xs font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent-strong transition-colors cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Registrar gasto
      </button>

      <Ventana refDialog={categoriaRef} titulo="Nueva categoría">
        <ActionForm
          mensajeExito="Categoría creada"
          action={crearCategoriaGasto}
          onExito={() => categoriaRef.current?.close()}
          className="flex flex-col gap-3.5"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categoryName" className="text-xs font-semibold text-foreground/80">
              Nombre *
            </label>
            <input id="categoryName" name="name" required className="field" placeholder="Alquiler oficina" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categoryType" className="text-xs font-semibold text-foreground/80">
              Tipo *
            </label>
            <select id="categoryType" name="type" required defaultValue="FIJO" className="field">
              <option value="FIJO">Fijo (se repite mes a mes)</option>
              <option value="VARIABLE">Variable (puntual, sin patrón)</option>
            </select>
          </div>
          <Pie onCancelar={() => categoriaRef.current?.close()} texto="Crear categoría" />
        </ActionForm>
      </Ventana>

      <Ventana refDialog={gastoRef} titulo="Registrar gasto">
        <ActionForm
          mensajeExito="Gasto registrado"
          action={registrarGasto}
          onExito={() => gastoRef.current?.close()}
          className="flex flex-col gap-3.5"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="expenseCategory" className="text-xs font-semibold text-foreground/80">
              Categoría *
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
              <label htmlFor="expenseAmount" className="text-xs font-semibold text-foreground/80">
                Monto *
              </label>
              <input id="expenseAmount" name="amount" type="number" step="0.01" required className="field" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="expenseCurrency" className="text-xs font-semibold text-foreground/80">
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
              <label htmlFor="expenseDate" className="text-xs font-semibold text-foreground/80">
                Fecha
              </label>
              <DatePicker id="expenseDate" name="occurredAt" />
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="expenseMethod" className="text-xs font-semibold text-foreground/80">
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
            <label htmlFor="expenseNotes" className="text-xs font-semibold text-foreground/80">
              Notas
            </label>
            <input id="expenseNotes" name="notes" className="field" placeholder="Opcional" />
          </div>
          <Pie onCancelar={() => gastoRef.current?.close()} texto="Registrar gasto" />
        </ActionForm>
      </Ventana>
    </div>
  );
}

function Ventana({
  refDialog,
  titulo,
  children,
}: {
  refDialog: React.RefObject<HTMLDialogElement | null>;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <dialog
      ref={refDialog}
      className="fixed inset-0 m-auto z-50 w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-border/60 bg-surface p-0 text-foreground shadow-premium backdrop:bg-black/50 backdrop:backdrop-blur-xs"
    >
      <div className="flex flex-col gap-4 p-6 sm:p-7">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-4">
          <h3 className="text-base font-bold text-foreground">{titulo}</h3>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => refDialog.current?.close()}
            className="rounded-lg p-1.5 text-muted hover:text-foreground hover:bg-surface/80 transition-colors cursor-pointer"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Pie({ onCancelar, texto }: { onCancelar: () => void; texto: string }) {
  return (
    <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
      <button
        type="button"
        onClick={onCancelar}
        className="rounded-xl border border-border/60 px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface/80 transition-colors cursor-pointer"
      >
        Cancelar
      </button>
      <button
        type="submit"
        className="rounded-xl bg-accent px-5 py-2 text-xs font-bold text-accent-foreground shadow-sm hover:bg-accent-strong transition-all cursor-pointer"
      >
        {texto}
      </button>
    </div>
  );
}
