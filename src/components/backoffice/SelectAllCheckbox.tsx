"use client";

import { useEffect, useRef } from "react";

// Tilda/destilda todos los checkboxes `name="contractIds"` asociados al
// form indicado y sincroniza las copias móvil/escritorio de ResponsiveDataGrid.
//
// Como ResponsiveDataGrid renderiza en el DOM tanto `mobileCards` como `table`
// (ocultando una de las dos con `display: none`), deshabilitamos automáticamente
// los checkboxes ocultos (`offsetParent === null`) para que `FormData` nunca
// envíe IDs duplicados ni arrastre filas ocultas que el usuario destildó,
// manteniendo además sincronizado el estado `checked` e `indeterminate` al redimensionar.
export function SelectAllCheckbox({ formId }: { formId: string }) {
  const masterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const selector = `input[type="checkbox"][name="contractIds"][form="${formId}"]`;

    function getBoxes() {
      return Array.from(document.querySelectorAll<HTMLInputElement>(selector));
    }

    function syncVisibilityAndMaster() {
      const boxes = getBoxes();
      const visible: HTMLInputElement[] = [];

      for (const cb of boxes) {
        const isHidden = cb.offsetParent === null;
        cb.disabled = isHidden;
        if (!isHidden) visible.push(cb);
      }

      if (!masterRef.current) return;
      if (visible.length === 0) {
        masterRef.current.checked = false;
        masterRef.current.indeterminate = false;
        return;
      }
      const checkedCount = visible.filter((cb) => cb.checked).length;
      masterRef.current.checked = checkedCount === visible.length;
      masterRef.current.indeterminate = checkedCount > 0 && checkedCount < visible.length;
    }

    function onDocumentChange(e: Event) {
      const target = e.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (!target.matches(selector)) return;

      // Sincroniza el gemelo móvil/desktop del mismo registro para conservar
      // la selección si se rota el dispositivo o cambia el tamaño de ventana.
      for (const cb of getBoxes()) {
        if (cb !== target && cb.value === target.value) {
          cb.checked = target.checked;
        }
      }
      syncVisibilityAndMaster();
    }

    function onFormReset() {
      requestAnimationFrame(syncVisibilityAndMaster);
    }

    syncVisibilityAndMaster();
    document.addEventListener("change", onDocumentChange);
    window.addEventListener("resize", syncVisibilityAndMaster);
    const form = document.getElementById(formId);
    form?.addEventListener("reset", onFormReset);

    return () => {
      document.removeEventListener("change", onDocumentChange);
      window.removeEventListener("resize", syncVisibilityAndMaster);
      form?.removeEventListener("reset", onFormReset);
    };
  }, [formId]);

  return (
    <input
      ref={masterRef}
      type="checkbox"
      aria-label="Seleccionar todos"
      className="h-4 w-4 accent-accent cursor-pointer rounded"
      onChange={(e) => {
        const checked = e.target.checked;
        document
          .querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="contractIds"][form="${formId}"]`)
          .forEach((cb) => {
            cb.checked = checked;
            cb.disabled = cb.offsetParent === null;
          });
      }}
    />
  );
}
