"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV_LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/propiedades", label: "Propiedades" },
  { href: "/equipo", label: "Nuestro equipo" },
] as const;

export function Header() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-50 border-b border-border/50 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link
          href="/"
          aria-label="Garcia Propiedades — inicio"
          className="transition-opacity hover:opacity-90 active:scale-[0.98] shrink-0"
        >
          <Logo />
        </Link>

        {/* Navegación Desktop */}
        <nav className="hidden md:flex items-center gap-2 text-sm font-medium">
          {NAV_LINKS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-xl px-3.5 py-2 transition-colors ${
                  active
                    ? "bg-accent-soft text-accent font-semibold"
                    : "text-muted hover:text-foreground hover:bg-surface/80"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="ml-2 pl-3 border-l border-border/60">
            <ThemeToggle />
          </div>
        </nav>

        {/* Acciones Móvil (ThemeToggle + Botón Hamburguesa) */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-expanded={isMobileMenuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:text-foreground hover:bg-surface border border-border/60 cursor-pointer transition-colors"
            aria-label="Abrir menú de navegación"
          >
            {isMobileMenuOpen ? (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Desplegable de Menú Móvil */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-b border-border/60 bg-surface/95 backdrop-blur-md px-4 py-3.5 shadow-premium">
          <nav className="flex flex-col gap-1.5 text-sm font-semibold">
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`px-3.5 py-2.5 rounded-xl transition-colors ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-foreground hover:bg-background"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
