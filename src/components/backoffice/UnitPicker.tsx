"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { buscarUnidades } from "@/app/backoffice/(app)/administraciones/actions";
import { PROPERTY_TYPES } from "@/lib/property-types";
import { unidadDelCodigo } from "@/lib/property-codes";

import type { UnitOption } from "@/lib/buscar-unidades";
export type { UnitOption };

// Mismo patrón de "buscar o crear" que ClientPicker, pero para Unit —
// el código de propiedad (Adinco) es la clave real de búsqueda, ya que
// es @unique en el schema.
export function UnitPicker({
  initialSelected = null,
  search = buscarUnidades,
}: {
  initialSelected?: UnitOption | null;
  search?: (query: string) => Promise<UnitOption[]>;
}) {
  const [selected, setSelected] = useState<UnitOption | null>(initialSelected);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UnitOption[]>([]);
  // Última búsqueda que volvió: el "no hay resultados" se muestra solo
  // cuando la búsqueda de lo escrito ya terminó.
  const [buscado, setBuscado] = useState("");
  const [showNew, setShowNew] = useState(false);
  // null = todavía no se eligió (la pregunta es obligatoria).
  const [esUnidad, setEsUnidad] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Se prende cuando el navegador frenó el envío por falta de unidad
  // (evento `invalid`), para marcar el bloque en rojo con el motivo.
  const [blocked, setBlocked] = useState(false);

  // Lo que se escribe en el buscador NO viaja con el formulario (el
  // input no tiene name): la unidad recién queda cargada al tocar un
  // resultado (unit.id) o al completar "Crear unidad nueva". Antes, quien
  // escribía el código y seguía de largo mandaba el alta sin unidad, el
  // servidor tiraba "Falta Código de propiedad" y ese error terminaba
  // tapado por un error interno de React (#441) — el agente veía una
  // pantalla rota sin saber qué faltaba. Ahora el buscador queda inválido
  // mientras esté a la vista, así el navegador frena el envío, lleva el
  // foco acá y dice qué hacer (mismo mecanismo de validación nativa que
  // DocumentosContratoFields).
  const missingUnitMessage =
    query.trim().length > 0
      ? `Escribiste "${query.trim()}" pero no elegiste ninguna unidad. Tocá el resultado de la lista; si no aparece, usá "+ Crear unidad nueva".`
      : 'Falta la unidad: buscala por código o dirección y tocá el resultado, o usá "+ Crear unidad nueva".';
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    searchInputRef.current?.setCustomValidity(missingUnitMessage);
  }, [missingUnitMessage, selected, showNew]);

  useEffect(() => {
    if (selected || !busquedaValida(query)) return;
    const handle = setTimeout(() => {
      startTransition(async () => {
        try {
          setResults(await search(query));
          setBuscado(query.trim());
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo buscar");
        }
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [query, selected, search]);

  if (selected) {
    return (
      <div className="flex flex-col gap-1.5 w-full">
        <span className="text-xs font-semibold text-foreground/80">Unidad de propiedad</span>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 px-4 py-3 shadow-2xs">
          {selected.id !== null ? (
            <input type="hidden" name="unit.id" value={selected.id} />
          ) : (
            <input type="hidden" name="unit.listingId" value={selected.listingId ?? ""} />
          )}
          <div className="text-sm text-foreground">
            <span className="font-bold">{selected.propertyCode}</span>
            <span className="ml-2 text-xs font-medium text-muted">· {selected.address}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setEsUnidad(null);
            }}
            className="text-xs font-semibold text-accent hover:text-accent-strong transition-colors cursor-pointer"
          >
            Cambiar
          </button>
        </div>
        {/* Si lo elegido ya es una unidad ("4/Lote 2") no hay nada que
            preguntar. Si es una propiedad, se pregunta siempre: en un
            loteo o un edificio la ficha es una sola, pero cada contrato o
            venta es sobre un lote o departamento distinto. */}
        {!unidadDelCodigo(selected.propertyCode) && (
          <AlcanceOperacion esUnidad={esUnidad} onChange={setEsUnidad} direccionBase={selected.address} />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-background/40 p-4 sm:p-5 shadow-2xs w-full">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Unidad de Propiedad</span>
        {!showNew && (
          <button
            type="button"
            onClick={() => {
              setShowNew(true);
              setBlocked(false);
              setEsUnidad(null);
            }}
            className="text-xs font-semibold text-accent hover:underline cursor-pointer"
          >
            + Crear unidad nueva
          </button>
        )}
      </div>

      {!showNew && (
        <>
          <div className="relative flex items-center w-full">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="pointer-events-none absolute left-4 text-accent"
            >
              <circle cx="11" cy="11" r="8" />
              <path strokeLinecap="round" d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onInvalid={() => setBlocked(true)}
              aria-invalid={blocked}
              aria-describedby={blocked ? "unit-picker-missing" : undefined}
              placeholder="Buscar por código de propiedad (Adinco) o dirección..."
              className={`w-full h-12 sm:h-13 pl-11 pr-4 rounded-2xl border ${blocked ? "border-destructive" : "border-border/80"} bg-background/70 text-sm font-semibold text-foreground placeholder:text-muted/60 shadow-xs transition-all duration-200 focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent-soft/40 outline-none`}
            />
          </div>
          {blocked && (
            <p id="unit-picker-missing" role="alert" className="text-xs font-semibold text-destructive">
              {missingUnitMessage}
            </p>
          )}
          {pending && <p className="text-xs text-muted">Buscando…</p>}
          {busquedaValida(query) && !pending && buscado === query.trim() && results.length === 0 && (
            <p className="text-xs text-muted">No hay propiedades con ese código o dirección. Si es nueva, usá &quot;+ Crear unidad nueva&quot;.</p>
          )}
          {busquedaValida(query) && results.length > 0 && (
            <ul className="flex flex-col gap-1.5 rounded-xl border border-border/80 bg-surface p-1.5 shadow-sm max-h-48 overflow-y-auto">
              {results.map((u) => (
                <li key={u.id ?? `ficha-${u.listingId}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(u);
                      setEsUnidad(null);
                      setQuery("");
                      setResults([]);
                      setBlocked(false);
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-background transition-colors cursor-pointer"
                  >
                    <span className="font-bold text-foreground">{u.propertyCode}</span>{" "}
                    <span className="text-xs text-muted">· {u.address}</span>
                    {u.id === null && <span className="ml-2 text-[10px] text-muted/80">(ficha, sin operaciones todavía)</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {showNew && (
        <div className="flex flex-col gap-4 pt-1">
          <div className="flex flex-col gap-3.5 w-full">
            <div className="flex flex-col gap-1 w-full">
              <label className="text-xs font-semibold text-foreground/80">
                {esUnidad ? "Código del loteo o edificio *" : "Código de propiedad *"}
              </label>
              <input name="unit.propertyCode" placeholder="Ej. 359" required className="field w-full" />
            </div>
            <AlcanceOperacion esUnidad={esUnidad} onChange={setEsUnidad} />
            <div className="flex flex-col gap-1 w-full">
              <label className="text-xs font-semibold text-foreground/80">Tipo de propiedad</label>
              <select name="unit.propertyType" defaultValue="" className="field w-full">
                <option value="" className="bg-surface text-foreground">Seleccionar tipo</option>
                {PROPERTY_TYPES.map((type) => (
                  <option key={type} value={type} className="bg-surface text-foreground">
                    {type}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1 w-full">
              <label className="text-xs font-semibold text-foreground/80">Dirección completa *</label>
              <input name="unit.address" placeholder="Calle, número, piso o depto" required className="field w-full" />
            </div>
            <div className="flex flex-col gap-1 w-full">
              <label className="text-xs font-semibold text-foreground/80">Ciudad</label>
              <input name="unit.city" placeholder="Ej. Corrientes" className="field w-full" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowNew(false)}
            className="w-fit text-xs font-semibold text-muted hover:text-foreground transition-colors cursor-pointer pt-1"
          >
            ← Volver a buscar unidad existente
          </button>
        </div>
      )}
      {error && <p className="text-xs font-semibold text-accent">{error}</p>}
    </div>
  );
}

// ¿La operación es sobre la propiedad entera o sobre una unidad dentro
// de ella? Obligatorio: el radio required frena el envío si no se
// eligió. Con "una unidad" se pide cuál (y, si la propiedad ya estaba
// cargada, su dirección, que arranca con la de la propiedad).
function AlcanceOperacion({
  esUnidad,
  onChange,
  direccionBase,
}: {
  esUnidad: boolean | null;
  onChange: (v: boolean) => void;
  direccionBase?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-border/80 bg-background/40 p-3">
      <legend className="px-1 text-xs font-semibold text-foreground/80">¿La operación es sobre…? *</legend>
      <label className="flex items-start gap-2 text-xs text-foreground/80 cursor-pointer">
        <input
          type="radio"
          name="unit.alcance"
          value="entera"
          required
          checked={esUnidad === false}
          onChange={() => onChange(false)}
          className="mt-0.5"
        />
        <span>La propiedad entera</span>
      </label>
      <label className="flex items-start gap-2 text-xs text-foreground/80 cursor-pointer">
        <input
          type="radio"
          name="unit.alcance"
          value="unidad"
          required
          checked={esUnidad === true}
          onChange={() => onChange(true)}
          className="mt-0.5"
        />
        <span>Una unidad dentro de ella: un lote de un loteo, un departamento o local de un edificio</span>
      </label>
      {esUnidad && (
        <div className="flex flex-col gap-3 pt-1">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-foreground/80">Lote o departamento *</label>
            <input name="unit.unidad" placeholder="Ej. Lote 2 Mz 3, 9° B" required className="field w-full" />
          </div>
          {direccionBase !== undefined && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-foreground/80">Dirección de la unidad *</label>
              <input name="unit.address" defaultValue={direccionBase} required className="field w-full" />
              <span className="text-[11px] text-muted">Completala con el piso y departamento o el lote, si hace falta.</span>
            </div>
          )}
          <p className="text-[11px] text-muted">
            Si esa unidad ya se usó en otra operación, se reutiliza: no se duplica.
          </p>
        </div>
      )}
    </fieldset>
  );
}

// Un número solo (un código) ya alcanza; texto, desde 2 letras.
function busquedaValida(q: string): boolean {
  const t = q.trim();
  return /^\d+$/.test(t) || t.length >= 2;
}
