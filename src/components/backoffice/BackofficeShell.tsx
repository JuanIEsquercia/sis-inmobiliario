"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { LogoutButton } from "./LogoutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GlobalSearch } from "./GlobalSearch";
import { AvisosProvider } from "./Avisos";

interface Profile {
  username: string;
  role: string;
  permissions: string[];
}

interface BackofficeShellProps {
  profile: Profile;
  // Se recibe ya renderizado desde el layout (server) envuelto en
  // Suspense, en vez de recibir los datos y renderizar la campanita
  // acá: así el shell no depende de que las alertas estén listas para
  // poder pintarse.
  alertsSlot: React.ReactNode;
  children: React.ReactNode;
}

const MOBILE_SHORTCUTS = [
  {
    href: "/backoffice",
    label: "Inicio",
    permission: null as string | null,
    icon: (cls: string) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className={cls}>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
    ),
  },
  {
    href: "/backoffice/administraciones",
    label: "Alquileres",
    permission: "administraciones.ver",
    icon: (cls: string) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className={cls}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0h2M5 21H3m4 0h10M9 7h1m-1 4h1m4-4h1m-1 4h1M9 15h1m4 0h1" />
      </svg>
    ),
  },
  {
    href: "/backoffice/visitas",
    label: "Visitas",
    permission: "visitas.ver",
    icon: (cls: string) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className={cls}>
        <circle cx="8" cy="15" r="4" />
        <path strokeLinecap="round" strokeLinejoin="round" d="m10.8 12.2 8.7-8.7M16 6l2.5 2.5M18.5 3.5 21 6" />
      </svg>
    ),
  },
  {
    href: "/backoffice/caja",
    label: "Caja",
    permission: "caja.ver",
    icon: (cls: string) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className={cls}>
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    ),
  },
] as const;

export function BackofficeShell({ profile, alertsSlot, children }: BackofficeShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const pathname = usePathname();
  const userInitials = profile.username.slice(0, 2).toUpperCase();

  const bottomLinks = MOBILE_SHORTCUTS.filter(
    (item) => !item.permission || profile.permissions.includes(item.permission)
  ).slice(0, 4);

  return (
    <AvisosProvider>
      <div className="flex min-h-full flex-1 flex-col">
        {/* Header Responsivo */}
        <header className="print:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-border/60 bg-background/85 backdrop-blur-md px-3 py-2.5 sm:px-6 sm:py-3 shadow-xs">
          <div className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2 min-w-0">
            {/* Botón Hamburguesa en Mobile y Tablet (< lg) */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:text-foreground hover:bg-surface/80 border border-border/50 cursor-pointer transition-colors"
              aria-label="Abrir menú"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <span className="h-2 w-2 rounded-full bg-accent animate-pulse shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-tight text-foreground truncate">Backoffice</span>
            <span className="text-muted/50 font-normal hidden md:inline">|</span>
            <span className="text-xs font-medium text-muted hidden md:inline truncate">Panel Inmobiliario</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <GlobalSearch />
            {alertsSlot}
            <div className="flex items-center gap-2 pr-1.5 sm:pr-3 border-r border-border/60">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/10 border border-accent/20 text-accent text-xs font-bold shadow-xs select-none flex-none">
                {userInitials}
              </div>
              <div className="hidden sm:flex flex-col">
                <span className="text-xs font-semibold text-foreground leading-tight">@{profile.username}</span>
                <span className="text-[9px] font-bold text-muted uppercase tracking-wider leading-none">
                  {profile.role === "ADMIN" ? "Administrador" : "Agente"}
                </span>
              </div>
            </div>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </header>

        {/* Área del Layout Principal */}
        <div className="flex flex-1 relative">
          {/* Backdrop (Fondo Oscuro) en Mobile/Tablet al Abrir Menú */}
          <div
            className={`
              fixed inset-0 z-45 bg-black/45 backdrop-blur-xs transition-opacity duration-300 lg:hidden
              ${isSidebarOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}
            `}
            onClick={() => setIsSidebarOpen(false)}
          />

          {/* Contenedor del Sidebar — fijo desde lg (1024px) para dar aire a tablets */}
          <aside
            className={`
              fixed inset-y-0 left-0 z-50 w-64 transform border-r border-border/60 bg-surface transition-transform duration-300 lg:relative lg:w-60 lg:translate-x-0 lg:z-auto lg:bg-surface/35
              ${isSidebarOpen ? "translate-x-0 shadow-premium" : "-translate-x-full lg:shadow-none"}
              flex flex-col print:hidden self-stretch
            `}
          >
            {/* Header del Sidebar Móvil/Tablet con Botón Cerrar */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/50 lg:hidden flex-none">
              <span className="text-xs font-bold uppercase tracking-wider text-muted">Navegación</span>
              <button
                type="button"
                onClick={() => setIsSidebarOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:text-foreground hover:bg-background/80 cursor-pointer"
                aria-label="Cerrar menú"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Menú Sidebar */}
            <div className="flex-1 overflow-y-auto no-scrollbar">
              <Sidebar permissions={profile.permissions} onLinkClick={() => setIsSidebarOpen(false)} />
            </div>
          </aside>

          {/* Contenido Principal */}
          <main className="min-w-0 flex-1 px-3.5 pt-5 pb-24 sm:px-6 sm:pt-7 lg:px-8 lg:py-8 bg-background/50 print:p-0 overflow-x-hidden w-full">
            {children}
          </main>
        </div>

        {/* Barra de Navegación Inferior en Móvil y Tablet (< lg) */}
        <nav
          aria-label="Accesos rápidos"
          className="print:hidden lg:hidden fixed inset-x-0 bottom-0 z-35 border-t border-border/70 bg-surface/95 backdrop-blur-md shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.12)] safe-pb"
        >
          <div className="mx-auto flex max-w-xl items-center justify-around px-1 pt-1.5 pb-1">
            {bottomLinks.map((item) => {
              const active =
                item.href === "/backoffice"
                  ? pathname === "/backoffice"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-w-[3.75rem] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold transition-colors ${
                    active ? "text-accent" : "text-muted hover:text-foreground"
                  }`}
                >
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      active ? "bg-accent-soft text-accent" : ""
                    }`}
                  >
                    {item.icon("h-4 w-4")}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="flex min-w-[3.75rem] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold text-muted hover:text-foreground cursor-pointer transition-colors"
            >
              <span className="flex h-7 w-11 items-center justify-center rounded-full">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-4 w-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </span>
              <span>Menú</span>
            </button>
          </div>
        </nav>
      </div>
    </AvisosProvider>
  );
}
