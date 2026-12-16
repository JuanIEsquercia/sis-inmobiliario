// Plan de "Actualizar fotos desde Adinco" de una ficha propia que vino de
// Adinco. Función pura (sin base de datos), para poder probarla sola.
//
// Deja las fotos de la ficha iguales a las del aviso de Adinco:
//   - suma las que Adinco tiene y la ficha no;
//   - quita las que vinieron de Adinco y Adinco ya no tiene (fotos
//     cambiadas o eliminadas allá);
//   - conserva las fotos subidas a mano en el sistema: nunca vinieron de
//     Adinco, así que Adinco no tiene por qué saber de ellas.
//
// Orden final: las de Adinco en el orden de Adinco (la destacada primero)
// y después las subidas a mano. El tope de fotos por propiedad se respeta
// sin quitar nunca una subida a mano: las de Adinco ocupan el lugar que
// queda.

export interface FotoActual {
  id: number;
  url: string;
}

export interface FotoDeAdinco {
  url: string;
  isFeatured: boolean;
  sortOrder: number;
}

export interface PlanFotos {
  // URLs de Adinco a agregar (todavía no están en la ficha), en orden.
  agregar: string[];
  // Fotos de la ficha que vinieron de Adinco y ya no van.
  quitar: number[];
  // Orden final: URL de Adinco (nueva o que ya estaba) o id de una foto
  // que ya estaba; se resuelve a ids después de crear las nuevas.
  orden: ({ url: string } | { id: number })[];
  // Si no hay nada que cambiar.
  alDia: boolean;
}

// Una foto subida a mano en el sistema guarda como url la de nuestro
// Storage; las que vinieron de Adinco guardan la del CDN de Adinco.
export function esFotoSubidaEnElSistema(url: string): boolean {
  return url.includes("/storage/v1/object/public/");
}

export function planFotosDesdeAdinco(actuales: FotoActual[], deAdinco: FotoDeAdinco[], maximo: number): PlanFotos {
  const manuales = actuales.filter((f) => esFotoSubidaEnElSistema(f.url));
  const deAdincoEnFicha = actuales.filter((f) => !esFotoSubidaEnElSistema(f.url));

  const lugar = Math.max(0, maximo - manuales.length);
  const objetivo = [...deAdinco]
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder)
    .map((f) => f.url)
    .filter((url, i, todas) => todas.indexOf(url) === i) // sin repetidas
    .slice(0, lugar);

  const enFicha = new Map(deAdincoEnFicha.map((f) => [f.url, f.id]));
  const objetivoSet = new Set(objetivo);

  const agregar = objetivo.filter((url) => !enFicha.has(url));
  const quitar = deAdincoEnFicha.filter((f) => !objetivoSet.has(f.url)).map((f) => f.id);
  const orden = [...objetivo.map((url) => ({ url })), ...manuales.map((f) => ({ id: f.id }))];

  return { agregar, quitar, orden, alDia: agregar.length === 0 && quitar.length === 0 };
}
