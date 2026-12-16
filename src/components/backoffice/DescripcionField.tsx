"use client";

import { useRef, useState } from "react";
import {
  MARCADORES,
  completarDescripcion,
  preciosEscritos,
  proponerMarcadores,
  type DatosParaDescripcion,
} from "@/lib/descripcion";

// Descripción de la ficha con marcadores ({precio}, {expensas},
// {direccion}) que el sitio completa con los datos de la ficha al
// mostrarla. Ver src/lib/descripcion.ts.
//
// - Botones para insertar cada marcador donde está el cursor.
// - Aviso si hay montos escritos a mano, con un botón que los reemplaza
//   por el marcador (los que se reconocen como el precio o las expensas).
// - Vista previa con lo que está cargado en el formulario en este
//   momento, aunque todavía no se haya guardado.

// Lee del formulario los campos que usan los marcadores.
function datosDelFormulario(form: HTMLFormElement | null | undefined): DatosParaDescripcion {
  const valor = (name: string) => {
    const el = form?.elements.namedItem(name);
    return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : "";
  };
  const marcado = (name: string, porDefecto = false) => {
    const el = form?.elements.namedItem(name);
    return el instanceof HTMLInputElement ? el.checked : porDefecto;
  };
  const calle = valor("addressName").trim();
  const altura = valor("addressNumber").trim();
  return {
    priceAmount: valor("priceAmount") || null,
    priceCurrency: valor("priceCurrency") || null,
    priceRaw: null,
    hidePrice: marcado("hidePrice"),
    expenses: valor("expenses") || null,
    expensesApproximate: marcado("expensesApproximate"),
    address: [calle, altura].filter(Boolean).join(" ") || null,
    addressName: calle || null,
    addressNumber: altura || null,
    showExactAddress: marcado("showExactAddress", true),
  };
}

export function DescripcionField({ defaultValue }: { defaultValue: string }) {
  const [texto, setTexto] = useState(defaultValue);
  // Texto de la vista previa ya completado, o null mientras se edita. Se
  // arma al apretar el botón: lee el formulario en ese momento.
  const [vista, setVista] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  const escritos = preciosEscritos(texto);

  function insertar(marcador: string) {
    const el = ref.current;
    const desde = el?.selectionStart ?? texto.length;
    const hasta = el?.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, desde) + marcador + texto.slice(hasta));
    setAviso(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(desde + marcador.length, desde + marcador.length);
    });
  }

  function reemplazar() {
    const datos = datosDelFormulario(ref.current?.form);
    if (datos.priceAmount === null) {
      setAviso("Cargá primero el monto de la ficha (sección Precio): el marcador va a mostrar ese valor.");
      return;
    }
    const r = proponerMarcadores(texto, datos);
    setTexto(r.texto);
    const viejos = r.cambios.filter((c) => !c.coincide && c.marcador === "{precio}");
    const partes: string[] = [];
    if (r.cambios.length > 0) partes.push(`Se reemplazaron ${r.cambios.length} monto(s) por su marcador.`);
    if (viejos.length > 0) partes.push(`Ojo: ${viejos.map((c) => c.antes).join(", ")} no coincidía con el precio de la ficha; ahora se muestra el de la ficha.`);
    if (r.sinTocar.length > 0) partes.push(`Quedaron escritos ${r.sinTocar.map((c) => c.texto).join(", ")}: no parecen el precio (seña, m², permuta...). Revisalos a mano.`);
    setAviso(partes.join(" ") || "No había montos para reemplazar.");
  }

  return (
    <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">Descripción*</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {MARCADORES.map((m) => (
            <button
              key={m.nombre}
              type="button"
              title={m.ayuda}
              onClick={() => insertar(m.texto)}
              className="rounded-md border border-border px-2 py-0.5 font-mono text-xs text-foreground hover:bg-surface"
            >
              {m.texto}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setVista(vista === null ? completarDescripcion(texto, datosDelFormulario(ref.current?.form)) : null)}
            className="rounded-md border border-border px-2 py-0.5 text-xs text-foreground hover:bg-surface"
          >
            {vista !== null ? "Editar" : "Vista previa"}
          </button>
        </div>
      </div>

      <textarea
        ref={ref}
        name="description"
        required
        rows={10}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className={`field ${vista !== null ? "hidden" : ""}`}
      />
      {vista !== null && (
        <p className="min-h-40 whitespace-pre-line rounded-lg border border-border bg-surface p-3 text-sm text-muted">{vista}</p>
      )}

      <p className="text-xs text-muted">
        Los marcadores se completan solos con los datos de la ficha: si cambia el precio, la descripción se actualiza sola.
      </p>

      {escritos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
          <span>
            Hay montos escritos a mano ({escritos.map((e) => e.texto).join(", ")}). Si cambia el precio de la ficha, van a quedar
            viejos en la descripción.
          </span>
          <button
            type="button"
            onClick={reemplazar}
            className="rounded-md border border-border bg-background px-2 py-0.5 font-medium hover:bg-surface"
          >
            Reemplazar por {"{precio}"}
          </button>
        </div>
      )}
      {aviso && <p className="text-xs text-foreground">{aviso}</p>}
    </div>
  );
}
