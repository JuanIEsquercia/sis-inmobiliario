"use client";

import { useEffect, useRef, useState } from "react";
import {
  MARCADORES,
  completarDescripcion,
  preciosEscritos,
  proponerMarcadores,
  type DatosParaDescripcion,
} from "@/lib/descripcion";
import { armarDescripcion, lineasPorCompletar, type DatosPlantilla } from "@/lib/plantilla-descripcion";
import { revisarCoherencia, type AvisoCoherencia } from "@/lib/coherencia-descripcion";

// Descripción de la ficha con marcadores ({precio}, {expensas},
// {direccion}) que el sitio completa con los datos de la ficha al
// mostrarla. Ver src/lib/descripcion.ts.
//
// - Botones para insertar cada marcador donde está el cursor.
// - Aviso si hay montos escritos a mano, con un botón que los reemplaza
//   por el marcador (los que se reconocen como el precio o las expensas).
// - Vista previa con lo que está cargado en el formulario en este
//   momento, aunque todavía no se haya guardado.
// - "Armar descripción": borrador con la plantilla de la inmobiliaria y
//   los datos del formulario (ver plantilla-descripcion.ts). Lo que falta
//   sale como "[completar: ...]" y el servidor no deja guardar hasta que
//   se resuelva.
// - Control de coherencia: avisa si el texto contradice la ficha o
//   menciona algo que la ficha no tiene cargado (ver
//   coherencia-descripcion.ts). Se recalcula al cambiar cualquier dato del
//   formulario. No impide guardar.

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

// Lee del formulario los datos que usa la plantilla.
function datosParaPlantilla(form: HTMLFormElement | null | undefined): DatosPlantilla {
  const valor = (name: string) => {
    const el = form?.elements.namedItem(name);
    return el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value.trim() : "";
  };
  const numero = (name: string) => {
    const n = Number(valor(name));
    return valor(name) !== "" && Number.isFinite(n) ? n : null;
  };
  const marcado = (name: string) => {
    const el = form?.elements.namedItem(name);
    return el instanceof HTMLInputElement ? el.checked : false;
  };
  const marcadas = (name: string) =>
    Array.from(form?.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]:checked`) ?? []).map((i) => i.value);
  return {
    operationType: valor("operationType"),
    propertyType: valor("propertyType"),
    propertySubtype: valor("propertySubtype") || null,
    rooms: numero("rooms"),
    bathrooms: numero("bathrooms"),
    floorArea: numero("floorArea"),
    plotArea: numero("plotArea"),
    uncoveredArea: numero("uncoveredArea"),
    backyardArea: numero("backyardArea"),
    coveredGarages: numero("coveredGarages"),
    semiCoveredGarages: numero("semiCoveredGarages"),
    openGarages: numero("openGarages"),
    addressFloor: valor("addressFloor") || null,
    neighborhood: valor("neighborhood") || null,
    city: valor("city") || null,
    condition: valor("condition") || null,
    isNew: marcado("isNew"),
    ageYears: numero("ageYears"),
    heating: valor("heating") || null,
    hotWater: valor("hotWater") || null,
    disposition: valor("disposition") || null,
    orientation: valor("orientation") || null,
    buildingCategory: valor("buildingCategory") || null,
    buildingMainElevators: numero("buildingMainElevators"),
    installations: marcadas("installations"),
    services: marcadas("services"),
    buildingAmenities: marcadas("buildingAmenities"),
    // Desplegable Sí / No / Sin dato.
    aptoCredito: valor("aptoCredito") === "true" ? true : valor("aptoCredito") === "false" ? false : null,
    aptoProfesional: marcado("aptoProfesional"),
    // La casilla sin marcar no distingue "no" de "no lo cargué": la
    // plantilla lo pide completar en vez de afirmar que no se aceptan.
    aceptaMascotas: marcado("aceptaMascotas") ? true : null,
    gatedCommunity: marcado("gatedCommunity"),
    depositMonths: numero("depositMonths"),
    taxesPaidBy: valor("taxesPaidBy") || null,
    waterPaidBy: valor("waterPaidBy") || null,
    expenses: numero("expenses"),
  };
}

export function DescripcionField({ defaultValue }: { defaultValue: string }) {
  const [texto, setTexto] = useState(defaultValue);
  // Texto de la vista previa ya completado, o null mientras se edita. Se
  // arma al apretar el botón: lee el formulario en ese momento.
  const [vista, setVista] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const [coherencia, setCoherencia] = useState<AvisoCoherencia[]>([]);

  // Lee el texto del propio campo (no del estado) porque corre desde un
  // evento del formulario.
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const revisar = () => setCoherencia(revisarCoherencia(ref.current?.value ?? "", datosParaPlantilla(form)));
    const inicial = requestAnimationFrame(revisar);
    form.addEventListener("change", revisar);
    return () => {
      cancelAnimationFrame(inicial);
      form.removeEventListener("change", revisar);
    };
  }, []);
  const contradice = coherencia.filter((a) => a.tipo === "contradice");
  const falta = coherencia.filter((a) => a.tipo === "falta");

  const escritos = preciosEscritos(texto);
  const porCompletar = lineasPorCompletar(texto);

  function armar() {
    const datos = datosParaPlantilla(ref.current?.form);
    if (!datos.operationType || !datos.propertyType) {
      setAviso("Elegí primero la operación y el tipo de propiedad: la plantilla depende de eso.");
      return;
    }
    if (texto.trim() !== "" && !window.confirm("Esto reemplaza la descripción actual por un borrador armado con los datos de la ficha. ¿Seguir?")) {
      return;
    }
    const borrador = armarDescripcion(datos);
    setTexto(borrador);
    setCoherencia(revisarCoherencia(borrador, datos));
    setVista(null);
    const faltan = lineasPorCompletar(borrador).length;
    setAviso(
      `Borrador armado con los datos de la ficha. Completá o borrá las ${faltan} línea(s) marcadas con [completar: ...] antes de guardar. Cuantos más datos tenga cargados la ficha, más completo sale.`
    );
  }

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
          <button
            type="button"
            onClick={armar}
            title="Arma un borrador con la plantilla de la inmobiliaria y los datos cargados en la ficha"
            className="rounded-md border border-accent/50 bg-accent/10 px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent/20"
          >
            Armar descripción
          </button>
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
      {porCompletar.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
          Faltan completar {porCompletar.length} línea(s) del borrador. No se puede guardar hasta resolverlas:
          <ul className="mt-1 list-disc pl-5">
            {porCompletar.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
      )}
      {contradice.length > 0 && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-foreground">
          La descripción no coincide con la ficha. Corregí el texto o el dato que esté mal:
          <ul className="mt-1 list-disc pl-5">
            {contradice.map((a, i) => <li key={i}>{a.mensaje}</li>)}
          </ul>
        </div>
      )}
      {falta.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-3 text-xs text-muted">
          Está en la descripción pero no cargado en la ficha (sin el dato no aparece en los filtros del sitio):
          <ul className="mt-1 list-disc pl-5">
            {falta.map((a, i) => <li key={i}>{a.mensaje}</li>)}
          </ul>
        </div>
      )}
      {aviso && <p className="text-xs text-foreground">{aviso}</p>}
    </div>
  );
}
