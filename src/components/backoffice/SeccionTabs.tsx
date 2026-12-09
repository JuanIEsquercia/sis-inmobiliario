import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth";
import { hijoActivo, rutaParaResaltar, seccionDeRuta } from "@/lib/navegacion";

/**
 * Pestañas de la sección en la que está la pantalla, sacadas del menú
 * (lib/nav-links.ts): mismos nombres, mismo orden y mismos permisos que
 * el menú lateral. Reemplaza a los componentes de pestañas que tenía
 * cada módulo con su propia lista copiada.
 *
 * Va también en las fichas (un contrato, una venta), para no perder de
 * vista en qué sección estás. Si a la ficha se llegó desde otra pestaña
 * de la misma sección (una liquidación abierta desde Morosidad), se
 * marca esa: ver rutaParaResaltar.
 *
 * `ruta` es el path de la pantalla (sin query); `desde`, el parámetro tal
 * como llegó.
 */
export async function SeccionTabs({ ruta, desde }: { ruta: string; desde?: string | string[] | null }) {
  const seccion = seccionDeRuta(ruta);
  if (!seccion?.children) return null;

  // Memoizado por request: no suma una consulta.
  const profile = await getCurrentProfile();
  const permisos = profile?.permissions ?? [];
  const visibles = seccion.children.filter((c) => !c.permission || permisos.includes(c.permission));
  if (visibles.length < 2) return null;

  const activo = hijoActivo(rutaParaResaltar(ruta, desde), visibles);

  return (
    <nav
      aria-label={seccion.label}
      className="mb-6 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-border/60 pb-3 print:hidden"
    >
      {visibles.map((tab) => {
        const isActive = tab.href === activo;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-200 ${
              isActive
                ? "bg-accent text-accent-foreground shadow-sm shadow-accent/20"
                : "text-muted hover:bg-surface hover:text-foreground border border-border/40"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
