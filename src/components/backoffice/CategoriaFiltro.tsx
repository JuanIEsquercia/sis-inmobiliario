"use client";

import { useRouter } from "next/navigation";

// Filtro de categoría de Egresos como desplegable (eran 15 botones).
// Al elegir, navega conservando el período que se está mirando.
export function CategoriaFiltro({
  categories,
  selected,
  baseHref,
}: {
  categories: { id: number; name: string }[];
  selected?: number;
  // URL del período actual, sin categoría (ya trae "?").
  baseHref: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Categoría"
      value={selected ?? ""}
      onChange={(e) => router.push(e.target.value ? `${baseHref}&categoria=${e.target.value}` : baseHref)}
      className="field h-9 w-full sm:w-56 text-xs font-semibold"
    >
      <option value="">Todas las categorías</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
