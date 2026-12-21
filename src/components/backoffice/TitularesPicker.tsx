"use client";

import { useState } from "react";

// Elegir varios titulares para una sola rendición (por ejemplo, todos los
// de una familia). El buscador filtra la lista y "Marcar los que se ven"
// tilda de una vez todos los que coinciden ("Sottile" → todos los
// Sottile). Los tildados viajan en el formulario como name="titular",
// uno por cada uno.

interface Titular {
  id: number;
  firstName: string;
  lastName: string;
}

const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function TitularesPicker({ titulares, elegidos }: { titulares: Titular[]; elegidos: number[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [marcados, setMarcados] = useState<Set<number>>(new Set(elegidos));

  const q = clave(busqueda.trim());
  const visibles = q ? titulares.filter((t) => clave(`${t.lastName} ${t.firstName}`).includes(q)) : titulares;

  const cambiar = (ids: number[], valor: boolean) =>
    setMarcados((prev) => {
      const nuevo = new Set(prev);
      for (const id of ids) {
        if (valor) nuevo.add(id);
        else nuevo.delete(id);
      }
      return nuevo;
    });

  return (
    <div className="flex min-w-72 flex-col gap-1.5 text-xs text-muted">
      <span>
        Titulares {marcados.size > 0 ? `(${marcados.size} elegido${marcados.size === 1 ? "" : "s"})` : "(todos los del grupo)"}
      </span>
      <div className="flex gap-1.5">
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por apellido o nombre"
          className="field flex-1"
        />
        <button
          type="button"
          onClick={() => cambiar(visibles.map((t) => t.id), true)}
          disabled={visibles.length === 0}
          className="rounded-md border border-border px-2 text-foreground hover:bg-surface disabled:opacity-40"
        >
          Marcar los que se ven
        </button>
        {marcados.size > 0 && (
          <button
            type="button"
            onClick={() => setMarcados(new Set())}
            className="rounded-md border border-border px-2 text-foreground hover:bg-surface"
          >
            Ninguno
          </button>
        )}
      </div>
      <div className="max-h-44 overflow-y-auto rounded-lg border border-border bg-background p-2">
        {titulares.map((t) => (
          // Los que no coinciden con la búsqueda se esconden, pero siguen
          // en el formulario: lo tildado no se pierde al buscar otra cosa.
          <label key={t.id} className={`flex items-center gap-2 py-0.5 text-foreground ${visibles.includes(t) ? "" : "hidden"}`}>
            <input
              type="checkbox"
              name="titular"
              value={t.id}
              checked={marcados.has(t.id)}
              onChange={(e) => cambiar([t.id], e.target.checked)}
            />
            {t.lastName}, {t.firstName}
          </label>
        ))}
        {visibles.length === 0 && <p className="py-1 text-muted">Ningún titular coincide.</p>}
      </div>
    </div>
  );
}
