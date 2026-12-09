import Link from "next/link";
import { soloPath, type Destino } from "@/lib/navegacion";

export interface Miga {
  label: string;
  /** Sin href es la pantalla actual (el último tramo). */
  href?: string;
}

/**
 * Cabecera de navegación de una ficha: dónde estás (Administraciones ›
 * Contrato N° 123 › Liquidación dic 2026, cada tramo cliqueable) y, si
 * llegaste desde otra pantalla, un "Volver" que te devuelve ahí.
 *
 * Si el "Volver" apunta al mismo lugar que el tramo de arriba (abriste la
 * liquidación desde su contrato), no se repite: el tramo pasa a usar ese
 * destino, que conserva el recorrido anterior del contrato.
 */
export function RutaNavegacion({ migas, volver }: { migas: Miga[]; volver?: Destino }) {
  const items = [...migas];
  let mostrarVolver = !!volver;

  if (volver) {
    for (let i = items.length - 1; i >= 0; i--) {
      const href = items[i].href;
      if (href && soloPath(href) === soloPath(volver.href)) {
        items[i] = { ...items[i], href: volver.href };
        mostrarVolver = false;
        break;
      }
    }
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      {mostrarVolver && volver && (
        <Link
          href={volver.href}
          className="inline-flex items-center gap-1 rounded-lg border border-accent/30 bg-accent/5 px-2.5 py-1 font-semibold text-accent hover:bg-accent/10 transition-colors"
        >
          <span aria-hidden>←</span> Volver a {volver.label}
        </Link>
      )}
      <nav aria-label="Ubicación" className="min-w-0">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted">
          {items.map((m, i) => (
            <li key={i} className="flex items-center gap-1.5 min-w-0">
              {i > 0 && <span aria-hidden className="text-muted/50">›</span>}
              {m.href ? (
                <Link href={m.href} className="font-semibold text-accent hover:underline truncate">
                  {m.label}
                </Link>
              ) : (
                <span aria-current="page" className="font-medium text-foreground/80 truncate">
                  {m.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
