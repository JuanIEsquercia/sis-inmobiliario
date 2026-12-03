import { FilterBar } from "@/components/FilterBar";

interface HeroProps {
  cities: string[];
  propertyTypes: string[];
}

export function Hero({ cities, propertyTypes }: HeroProps) {
  return (
    <section className="relative overflow-hidden border-b border-border/60">
      <div
        className="absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(120% 100% at 15% 0%, var(--accent-soft) 0%, transparent 58%), radial-gradient(90% 90% at 100% 0%, var(--accent-soft) 0%, transparent 45%)",
        }}
      />

      <div className="mx-auto max-w-6xl px-4 pt-10 pb-14 sm:px-6 sm:pt-16 sm:pb-24">
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent-soft/70 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          García Propiedades
        </span>
        <h1 className="mb-3 max-w-2xl text-3xl font-bold tracking-tight text-foreground sm:text-5xl leading-[1.1]">
          Encontrá tu próxima propiedad en Corrientes
        </h1>
        <p className="mb-7 sm:mb-10 max-w-xl text-sm text-muted sm:text-lg leading-relaxed">
          Casas, departamentos, campos y terrenos en venta y alquiler — con el respaldo de una inmobiliaria de
          confianza hace años en la ciudad.
        </p>

        <FilterBar action="/propiedades" cities={cities} propertyTypes={propertyTypes} defaults={{}} />
      </div>
    </section>
  );
}
